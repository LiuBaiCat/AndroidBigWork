package cn.scujj;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import static cn.scujj.Catalog.check;

@RestController
@RequestMapping("/api")
class AnnualReport {
    static final ZoneId ZONE=ZoneId.of("Asia/Shanghai");
    static final long DAY=86400000L;
    static final int MIN_SAMPLE=3;
    static final int RETENTION_DAYS=730;
    static final List<String> TASTES=List.of("咸香","清淡","香辣");
    static final List<String> INGREDIENT_TAGS=List.of("鸡肉","鸡蛋","牛肉","猪肉","鱼肉","虾","面食","辣椒","米饭","玉米","胡萝卜","土豆");
    static final String PRICE_NOTICE="仅按当前收录的演示菜价或菜品价格累计，用于课程展示，不是实际支付金额，也不是真实账单。";

    record Meal(String dish,long at){}
    record DishInfo(String id,String name,String place,String placeName,String taste,double price,List<String> tags){}
    record StageSummary(int totalMeals,int classifiedMeals,boolean sufficient,Map<String,Integer> counts,List<String> topTastes,String dominantTaste){}

    private final Accounts accounts;
    private final Catalog catalog;
    private final JdbcTemplate db;
    private final ObjectMapper json;

    // AnnualReport 只需要读取公共目录和历史，不修改账号口味画像。
    AnnualReport(Accounts accounts,Catalog catalog,JdbcTemplate db,ObjectMapper json){
        this.accounts=accounts;this.catalog=catalog;this.db=db;this.json=json;
    }

    Map<String,DishInfo> dishes(){
        var all=new LinkedHashMap<String,DishInfo>();
        var labels=new LinkedHashMap<String,String>();
        for(var venue:catalog.published()){
            String place=venue.path("id").asText(),name=venue.path("name").asText(place),shop=venue.path("shop").asText("").strip(),hall=venue.path("hall").asText("").strip();
            String label=!shop.isEmpty()?(hall.isEmpty()?shop:hall+" · "+shop):name;
            labels.put(place,label);
            for(var item:venue.path("menu")){
                if(!item.path("active").asBoolean())continue;
                String id=item.path("id").asText(""),dishName=item.path("name").asText("");
                if(id.isEmpty()||dishName.isEmpty())continue;
                String rawTaste=item.path("taste").asText("");
                String taste=TASTES.contains(rawTaste)?rawTaste:null;
                var tags=new ArrayList<String>();
                if(item.path("tags").isArray()){
                    for(var tag:item.path("tags"))if(tag.isTextual()&&!tag.asText().isBlank()&&!tags.contains(tag.asText()))tags.add(tag.asText());
                }else{
                    String category=item.path("category").asText("").strip();
                    if(!category.isEmpty())tags.add(category);
                }
                all.put(id,new DishInfo(id,dishName,place,label,taste,item.path("price").asDouble(0d),List.copyOf(tags)));
            }
        }
        for(var entry:catalog.samples.entrySet()){
            String place=entry.getKey(),label=labels.getOrDefault(place,place);
            for(String id:entry.getValue()){
                var dish=TasteProfile.SAMPLE_DISHES.get(id);
                if(dish==null)continue;
                String taste=TASTES.contains(dish.taste())?dish.taste():null;
                all.put(id,new DishInfo(id,dish.name(),place,label,taste,dish.price(),dish.tags()));
            }
        }
        return all;
    }

    List<Meal> records(long uid,long start,long end,long now){
        return db.query("SELECT dish,eaten FROM meal_history WHERE uid=? AND eaten>=? AND eaten<? AND eaten<=? ORDER BY eaten ASC",
            (r,i)->new Meal(r.getString(1),r.getLong(2)),uid,start,end,now);
    }

    int month(long at){
        return Instant.ofEpochMilli(at).atZone(ZONE).getMonthValue();
    }

    StageSummary stageSummary(List<Meal> rows,Map<String,DishInfo> dishes){
        var counts=new LinkedHashMap<String,Integer>();
        for(String taste:TASTES)counts.put(taste,0);
        int classified=0;
        for(var meal:rows){
            var dish=dishes.get(meal.dish());
            if(dish!=null&&dish.taste()!=null&&TASTES.contains(dish.taste())){
                counts.merge(dish.taste(),1,Integer::sum);classified++;
            }
        }
        int max=0;for(int value:counts.values())max=Math.max(max,value);
        var tops=new ArrayList<String>();
        if(max>0)for(String taste:TASTES)if(counts.get(taste)==max)tops.add(taste);
        boolean sufficient=rows.size()>=MIN_SAMPLE&&classified>=MIN_SAMPLE;
        String dominant=sufficient&&tops.size()==1?tops.get(0):null;
        return new StageSummary(rows.size(),classified,sufficient,counts,tops,dominant);
    }

    void putTasteDistribution(ObjectNode parent,Map<String,Integer> counts,int classified){
        ArrayNode array=parent.putArray("distribution");
        for(String taste:TASTES){
            int value=counts.getOrDefault(taste,0);
            double share=classified>0?Math.round(value*1000d/classified)/10d:0d;
            array.addObject().put("name",taste).put("count",value).put("share",share);
        }
    }

    void putTops(ObjectNode parent,List<String> tops){
        ArrayNode array=parent.putArray("topTastes");for(String taste:tops)array.add(taste);
    }

    ObjectNode stageNode(StageSummary stage){
        var out=json.createObjectNode();
        out.put("totalMeals",stage.totalMeals()).put("classifiedMeals",stage.classifiedMeals())
            .put("minimumSample",MIN_SAMPLE).put("sufficient",stage.sufficient());
        putTasteDistribution(out,stage.counts(),stage.classifiedMeals());
        putTops(out,stage.topTastes());
        if(stage.dominantTaste()==null)out.putNull("dominantTaste");else out.put("dominantTaste",stage.dominantTaste());
        return out;
    }

    @GetMapping("/annual-report")
    ObjectNode get(HttpServletRequest req,@RequestParam(name="year",required=false) String rawYear){
        long uid=accounts.me(req).id();
        long now=System.currentTimeMillis();
        int currentYear=Instant.ofEpochMilli(now).atZone(ZONE).getYear();
        int year=currentYear;
        if(rawYear!=null&&!rawYear.isBlank()){
            String value=rawYear.strip();
            check(value.matches("\\d{4}"),"年度格式无效");
            year=Integer.parseInt(value);
        }
        check(year>=2000&&year<=currentYear,"年度范围仅支持当前自然年及历史年份");
        long start=LocalDate.of(year,1,1).atStartOfDay(ZONE).toInstant().toEpochMilli();
        long end=LocalDate.of(year+1,1,1).atStartOfDay(ZONE).toInstant().toEpochMilli();

        var allDishes=dishes();
        var rows=records(uid,start,end,now);
        var dishCounts=new LinkedHashMap<String,Integer>();
        var placeCounts=new LinkedHashMap<String,Integer>();
        var ingredientCounts=new LinkedHashMap<String,Integer>();
        int[] months=new int[12];
        int unmatched=0,ingredientClassified=0,priced=0;
        double referenceCost=0d;
        Set<String> ingredients=new HashSet<>(INGREDIENT_TAGS);

        for(var meal:rows){
            var dish=allDishes.get(meal.dish());
            if(dish==null)unmatched++;
            dishCounts.merge(meal.dish(),1,Integer::sum);
            if(dish!=null&&dish.place()!=null&&!dish.place().isBlank()&&!dish.place().equals("unknown"))
                placeCounts.merge(dish.place(),1,Integer::sum);
            months[month(meal.at())-1]++;
            if(dish!=null){
                boolean matched=false;
                for(String tag:new LinkedHashSet<>(dish.tags())){
                    if(ingredients.contains(tag)){ingredientCounts.merge(tag,1,Integer::sum);matched=true;}
                }
                if(matched)ingredientClassified++;
                if(dish.price()>0){referenceCost+=dish.price();priced++;}
            }
        }

        int total=rows.size();
        var out=json.createObjectNode();
        out.put("year",year).put("generatedAt",now).put("timezone",ZONE.getId());
        out.put("scope","account").put("scopeLabel","账号云端同步记录");
        boolean completeYear=start>=now-RETENTION_DAYS*DAY;
        out.put("completeYear",completeYear).put("retentionDays",RETENTION_DAYS).putNull("retentionLimit");
        out.put("notice",completeYear
            ?"统计当前账号在 "+year+" 自然年（北京时间）已同步保存的全部用餐记录；服务端保留最近 730 天，可覆盖"+(year==currentYear?"当前":"该")+"自然年。切换账号不会读取其他账号记录。"
            :"服务端仅保留最近 730 天，"+year+" 年更早的记录可能已清理，因此本报告不代表完整全年。");
        out.put("hasData",total>0).put("totalMeals",total).put("uniqueDishes",dishCounts.size())
            .put("uniquePlaces",placeCounts.size()).put("unmatchedMeals",unmatched);

        ArrayNode topDishes=out.putArray("topDishes");
        if(!dishCounts.isEmpty()){
            int max=Collections.max(dishCounts.values());
            var ids=new ArrayList<String>();
            for(var entry:dishCounts.entrySet())if(entry.getValue()==max)ids.add(entry.getKey());
            Collections.sort(ids);
            for(String id:ids){
                var dish=allDishes.get(id);
                var node=topDishes.addObject().put("id",id).put("count",dishCounts.get(id));
                if(dish==null)node.put("name","菜品已下架或暂未同步").put("place","").put("placeName","地点未知").put("taste","").put("price",0d);
                else{
                    node.put("name",dish.name()).put("place",dish.place()==null?"":dish.place())
                        .put("placeName",dish.placeName()==null?"":dish.placeName())
                        .put("taste",dish.taste()==null?"":dish.taste()).put("price",dish.price());
                }
            }
        }

        ArrayNode topPlaces=out.putArray("topPlaces");
        if(!placeCounts.isEmpty()){
            int max=Collections.max(placeCounts.values());
            var ids=new ArrayList<String>();
            for(var entry:placeCounts.entrySet())if(entry.getValue()==max)ids.add(entry.getKey());
            Collections.sort(ids);
            for(String place:ids){
                var label=allDishes.values().stream().filter(d->place.equals(d.place())).map(DishInfo::placeName).filter(Objects::nonNull).findFirst().orElse(place);
                topPlaces.addObject().put("id",place).put("name",label).put("count",placeCounts.get(place));
            }
        }

        ArrayNode monthly=out.putArray("monthly");
        for(int index=0;index<12;index++){
            int value=months[index];
            monthly.addObject().put("month",index+1).put("label",(index+1)+" 月").put("count",value)
                .put("share",total>0?Math.round(value*1000d/total)/10d:0d);
        }

        var tasteCounts=new LinkedHashMap<String,Integer>();
        for(String taste:TASTES)tasteCounts.put(taste,0);
        int classified=0;
        for(var meal:rows){
            var dish=allDishes.get(meal.dish());
            if(dish!=null&&dish.taste()!=null&&TASTES.contains(dish.taste())){
                tasteCounts.merge(dish.taste(),1,Integer::sum);classified++;
            }
        }
        ArrayNode tastes=out.putArray("tasteDistribution");
        for(String taste:TASTES){
            int value=tasteCounts.get(taste);
            double share=classified>0?Math.round(value*1000d/classified)/10d:0d;
            tastes.addObject().put("name",taste).put("count",value).put("share",share);
        }
        out.put("tasteClassifiedMeals",classified).put("tasteUnclassifiedMeals",total-classified);

        var ingredientsNode=out.putArray("ingredientDistribution");
        ingredientCounts.entrySet().stream()
            .sorted(Comparator.<Map.Entry<String,Integer>>comparingInt(Map.Entry::getValue).reversed().thenComparing(Map.Entry::getKey))
            .forEach(entry->ingredientsNode.addObject().put("name",entry.getKey()).put("count",entry.getValue()));
        out.put("ingredientClassifiedMeals",ingredientClassified).put("ingredientUnclassifiedMeals",total-ingredientClassified);

        int maxTaste=0;for(int value:tasteCounts.values())maxTaste=Math.max(maxTaste,value);
        var topTastes=new ArrayList<String>();
        if(maxTaste>0)for(String taste:TASTES)if(tasteCounts.get(taste)==maxTaste)topTastes.add(taste);
        boolean preferenceSufficient=total>=MIN_SAMPLE&&classified>=MIN_SAMPLE;
        String dominantTaste=preferenceSufficient&&topTastes.size()==1?topTastes.get(0):null;
        String preferenceNotice;
        if(total==0)preferenceNotice="暂无用餐记录，暂不能归纳口味偏好。";
        else if(!preferenceSufficient)preferenceNotice="样本不足：当前记录 "+total+" 次，其中可识别口味 "+classified+" 次；至少需要 "+MIN_SAMPLE+" 次记录且 "+MIN_SAMPLE+" 次可识别口味，才判断稳定口味倾向。";
        else if(topTastes.size()>1)preferenceNotice="可识别口味中 "+String.join("、",topTastes)+" 次数并列最多，暂不判定单一主口味。";
        else preferenceNotice="当前记录中“"+dominantTaste+"”次数最多；仅反映已记录菜品的口味标签，不代表营养或健康结论。";

        var preference=out.putObject("preference");
        preference.put("sampleCount",total).put("classifiedMeals",classified).put("minimumSample",MIN_SAMPLE)
            .put("sufficient",preferenceSufficient);
        putTops(preference,topTastes);
        if(dominantTaste==null)preference.putNull("dominantTaste");else preference.put("dominantTaste",dominantTaste);
        preference.put("notice",preferenceNotice);

        var firstRows=new ArrayList<Meal>();
        var secondRows=new ArrayList<Meal>();
        for(var meal:rows)(month(meal.at())<=6?firstRows:secondRows).add(meal);
        var first=stageSummary(firstRows,allDishes);
        var second=stageSummary(secondRows,allDishes);
        var stage=preference.putObject("stage");
        stage.put("label","1–6 月 / 7–12 月").put("minimumPerStage",MIN_SAMPLE);
        String direction,stageMessage;
        if(!first.sufficient()||!second.sufficient()){
            direction="insufficient";
            stageMessage="阶段样本不足，暂不判断偏好变化（1–6 月可识别 "+first.classifiedMeals()+" 次，7–12 月可识别 "+second.classifiedMeals()+" 次；每个阶段至少需要 "+MIN_SAMPLE+" 次记录且 "+MIN_SAMPLE+" 次可识别口味）。";
        }else if(first.topTastes().size()!=1||second.topTastes().size()!=1){
            direction="tie";
            stageMessage="至少一个阶段出现并列口味，当前记录不足以判断单一偏好变化。";
        }else if(first.dominantTaste().equals(second.dominantTaste())){
            direction="same";
            stageMessage="两个阶段都以"+first.dominantTaste()+"为主，当前记录未显示明显口味变化。";
        }else{
            direction="shift";
            stageMessage="前半年以"+first.dominantTaste()+"为主，后半年以"+second.dominantTaste()+"为主；仅反映已记录菜品的口味标签，不代表真实消费或营养结论。";
        }
        stage.put("sufficient",!direction.equals("insufficient")&&!direction.equals("tie"))
            .put("direction",direction).put("message",stageMessage);
        stage.set("first",stageNode(first));stage.set("second",stageNode(second));

        out.put("sampleSufficient",preferenceSufficient)
            .put("estimatedReferenceCost",Math.round(referenceCost*100d)/100d)
            .put("pricedMeals",priced).put("unpricedMeals",total-priced)
            .put("priceNotice",PRICE_NOTICE);
        return out;
    }
}





