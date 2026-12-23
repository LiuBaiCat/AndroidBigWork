package cn.scujj;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.servlet.http.HttpServletRequest;
import java.util.*;
import java.util.regex.Pattern;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import static cn.scujj.Catalog.check;

@RestController
@RequestMapping("/api")
class TasteProfile {
    static final long DAY=86400000L;
    static final List<Integer> BUDGETS=List.of(8,10,12,15,20,30);
    static final List<Integer> WALKS=List.of(5,8,10,15);
    static final List<String> TASTES=List.of("不限","咸香","清淡","香辣");
    static final List<String> AVOID=List.of("辣椒","鸡蛋","牛肉","猪肉","鸡肉","鱼肉","虾","面食");
    static final Pattern ID=Pattern.compile("[A-Za-z0-9_-]{1,48}");

    /*
     * 临时演示假数据：内置菜品名称、价格、口味、食材和步行时间仅用于课程演示时
     * 归纳口味画像。它们不是学校真实菜单，后续由商家/学生上传并经审核的真实资料替换。
     */
    static final Map<String,Dish> SAMPLE_DISHES;
    static {
        var dishes=new LinkedHashMap<String,Dish>();
        dish(dishes,"chicken","罗勒鸡肉饭",13,"咸香",List.of("鸡肉","鸡蛋","米饭"),4);
        dish(dishes,"egg","家常蛋炒饭",9,"清淡",List.of("鸡蛋","米饭"),4);
        dish(dishes,"fish","香煎鱼排饭",15,"咸香",List.of("鱼肉","米饭"),4);
        dish(dishes,"beef","香辣牛肉面",14,"香辣",List.of("牛肉","辣椒","面食"),7);
        dish(dishes,"tofu","香辣鲜虾饭",10,"香辣",List.of("虾","辣椒","米饭"),7);
        dish(dishes,"soup","鲜虾溏心蛋面",12,"清淡",List.of("虾","鸡蛋","面食"),7);
        dish(dishes,"salad","牛油果能量碗",16,"清淡",List.of("鸡蛋","玉米"),5);
        dish(dishes,"corn","玉米时蔬沙拉",11,"清淡",List.of("玉米","胡萝卜"),5);
        dish(dishes,"pork","招牌烤排骨",15,"咸香",List.of("猪肉","鸡蛋","米饭"),10);
        dish(dishes,"spicy","香辣拌面",12,"香辣",List.of("辣椒","面食"),10);
        dish(dishes,"wrap","街角炸鸡柳",8,"咸香",List.of("鸡肉","面食"),9);
        dish(dishes,"cake","香辣土豆角",6,"香辣",List.of("辣椒","土豆"),9);
        SAMPLE_DISHES=Collections.unmodifiableMap(dishes);
    }
    static void dish(Map<String,Dish> map,String id,String name,int price,String taste,List<String> tags,int mins){
        map.put(id,new Dish(name,taste,price,tags,mins));
    }
    record Dish(String name,String taste,int price,List<String> tags,int mins){}
    record Row(ObjectNode profile,int revision){}

    private final Accounts accounts;
    private final Catalog catalog;
    private final JdbcTemplate db;
    private final ObjectMapper json;
    TasteProfile(Accounts accounts,Catalog catalog,JdbcTemplate db,ObjectMapper json){
        this.accounts=accounts;this.catalog=catalog;this.db=db;this.json=json;
    }
    ObjectNode emptyStats(){return json.createObjectNode().put("sampleCount",0).put("sufficient",false).put("lastAt",0).put("recentDays",365);}
    List<ObjectNode> history(long uid){
        return db.query("SELECT dish,eaten FROM meal_history WHERE uid=? ORDER BY eaten DESC LIMIT 100",
            (r,i)->json.createObjectNode().put("id",r.getString(1)).put("at",r.getLong(2)),uid);
    }
    Map<String,Dish> dishes(){
        var all=new LinkedHashMap<>(SAMPLE_DISHES);
        db.query("SELECT v.payload,m.menu FROM merchants m JOIN venues v ON v.id=m.venue",r->{
            var venue=catalog.parse(r.getString(1));
            int mins=venue.path("mins").isInt()&&venue.path("mins").asInt()>0?venue.path("mins").asInt():10;
            for(var item:catalog.parse(r.getString(2)).path("items")){
                if(!item.path("active").asBoolean())continue;
                String id=item.path("id").asText(""),name=item.path("name").asText("");
                if(id.isEmpty()||name.isEmpty())continue;
                String taste=item.path("taste").asText("不限");
                if(!TASTES.contains(taste))taste="不限";
                String category=item.path("category").asText("").strip();
                all.put(id,new Dish(name,taste,item.path("price").asInt(0),category.isEmpty()?List.of():List.of(category),mins));
            }
        });
        return all;
    }
    record Sample(int count,boolean sufficient,long lastAt,double weightedPrice,double weightedWalk,
                  double weight,Map<String,Double> tastes,double tasteWeight){}
    Sample sample(long uid,long now){
        var all=dishes();
        int count=0;long lastAt=0;double price=0,walk=0,weight=0,tasteWeight=0;
        var tastes=new LinkedHashMap<String,Double>();
        for(var row:history(uid)){
            long at=row.path("at").asLong();
            if(at<now-365*DAY||at>now+5*60*1000)continue;
            var dish=all.get(row.path("id").asText());
            if(dish==null)continue;
            long age=Math.max(0,now-at);
            double w=age<30*DAY?1.0:age<90*DAY?0.65:0.35;
            count++;lastAt=Math.max(lastAt,at);weight+=w;
            price+=dish.price()*w;walk+=dish.mins()*w;
            if(TASTES.contains(dish.taste())&&!dish.taste().equals("不限")){
                tastes.merge(dish.taste(),w,Double::sum);tasteWeight+=w;
            }
        }
        return new Sample(count,count>=2,lastAt,weight>0?price/weight:0,weight>0?walk/weight:0,weight,tastes,tasteWeight);
    }
    ObjectNode statsNode(Sample sample){
        return json.createObjectNode().put("sampleCount",sample.count()).put("sufficient",sample.sufficient())
            .put("lastAt",sample.lastAt()).put("recentDays",365);
    }
    int ceilAllowed(double value,List<Integer> allowed){
        for(int item:allowed)if(item>=value)return item;
        return allowed.get(allowed.size()-1);
    }
    String topTaste(Map<String,Double> tastes){
        if(tastes.isEmpty())return "不限";
        String best=null;double bestValue=-1,second=-1;
        for(String taste:List.of("咸香","清淡","香辣")){
            double value=tastes.getOrDefault(taste,0d);
            if(value>bestValue+0.0001){second=bestValue;bestValue=value;best=taste;}
            else if(value>second)second=value;
        }
        if(bestValue<1.2||(second>=0&&Math.abs(bestValue-second)<0.05))return "不限";
        return best==null?"不限":best;
    }
    ObjectNode infer(long uid,long now){
        var sample=sample(uid,now);
        if(!sample.sufficient()||sample.weight()<=0)return null;
        var profile=json.createObjectNode();
        profile.put("enabled",true)
            .put("budget",ceilAllowed(sample.weightedPrice(),BUDGETS))
            .put("mins",ceilAllowed(sample.weightedWalk(),WALKS))
            .put("taste",topTaste(sample.tastes()));
        profile.putArray("avoid");
        profile.put("source","auto").put("sampleCount",sample.count()).put("updated",now);
        return profile;
    }
    Row row(long uid){
        var rows=db.query("SELECT payload,revision FROM taste_profiles WHERE uid=?",(r,i)->new Row(catalog.parse(r.getString(1)),r.getInt(2)),uid);
        return rows.isEmpty()?null:rows.get(0);
    }
    void store(long uid,ObjectNode profile,long now){
        db.update("INSERT INTO taste_profiles(uid,payload,revision,updated) VALUES(?,?,1,?) ON DUPLICATE KEY UPDATE payload=VALUES(payload),revision=revision+1,updated=VALUES(updated)",
            uid,profile.toString(),now);
    }
    ObjectNode view(long uid,long now){
        var out=json.createObjectNode();
        var row=row(uid);
        if(row==null)out.putNull("profile");
        else out.set("profile",row.profile());
        out.set("stats",statsNode(sample(uid,now)));
        out.put("revision",row==null?0:row.revision());
        return out;
    }

    @GetMapping("/profile")
    ObjectNode get(HttpServletRequest req){
        long uid=accounts.me(req).id();
        return view(uid,System.currentTimeMillis());
    }

    @Transactional
    @PostMapping("/profile")
    ObjectNode save(HttpServletRequest req,@RequestBody ObjectNode input){
        long uid=accounts.me(req).id();long now=System.currentTimeMillis();
        ObjectNode profile=validate(input.path("profile"));
        var sample=sample(uid,now);
        profile.put("source","custom").put("sampleCount",sample.count()).put("updated",now);
        store(uid,profile,now);
        return view(uid,now);
    }

    @Transactional
    @PostMapping("/profile/derive")
    ObjectNode derive(HttpServletRequest req){
        long uid=accounts.me(req).id();long now=System.currentTimeMillis();
        ObjectNode inferred=infer(uid,now);
        if(inferred==null)db.update("DELETE FROM taste_profiles WHERE uid=?",uid);
        else store(uid,inferred,now);
        return view(uid,now);
    }

    ObjectNode validate(JsonNode input){
        check(input!=null&&input.isObject(),"请填写口味画像");
        JsonNode budget=input.path("budget"),mins=input.path("mins"),taste=input.path("taste"),enabled=input.path("enabled"),avoid=input.path("avoid");
        check(budget.isInt()&&BUDGETS.contains(budget.asInt()),"画像预算无效");
        check(mins.isInt()&&WALKS.contains(mins.asInt()),"画像步行时间无效");
        check(taste.isTextual()&&TASTES.contains(taste.asText()),"画像口味无效");
        check(enabled.isBoolean(),"画像开关无效");
        check(avoid.isArray()&&avoid.size()<=AVOID.size(),"画像少推荐食材无效");
        var list=new ArrayList<String>();
        for(var item:avoid){check(item.isTextual()&&AVOID.contains(item.asText())&&!list.contains(item.asText()),"画像少推荐食材无效");list.add(item.asText());}
        var out=json.createObjectNode().put("enabled",enabled.asBoolean()).put("budget",budget.asInt())
            .put("mins",mins.asInt()).put("taste",taste.asText());
        var array=out.putArray("avoid");for(String item:list)array.add(item);
        return out;
    }

    @GetMapping("/history")
    List<ObjectNode> historyGet(HttpServletRequest req){
        return history(accounts.me(req).id());
    }

    @Transactional
    @PostMapping("/history/sync")
    ObjectNode sync(HttpServletRequest req,@RequestBody ObjectNode input){
        long uid=accounts.me(req).id(),now=System.currentTimeMillis();
        JsonNode items=input.path("items");
        check(items.isArray()&&items.size()<=100,"用餐记录同步最多 100 条");
        long minAt=now-730*DAY,maxAt=now+5*60*1000;
        for(var item:items){
            check(item.isObject()&&item.path("id").isTextual()&&ID.matcher(item.path("id").asText()).matches(),"用餐记录菜品无效");
            String id=item.path("id").asText();
            check(catalog.visibleDish(id),"用餐记录菜品不存在");
            JsonNode at=item.path("at");
            check(at.isIntegralNumber()&&at.asLong()>=minAt&&at.asLong()<=maxAt,"用餐记录时间无效");
            db.update("INSERT IGNORE INTO meal_history(uid,dish,eaten) VALUES(?,?,?)",uid,id,at.asLong());
        }
        db.update("DELETE FROM meal_history WHERE uid=? AND eaten<?",uid,minAt);
        var current=row(uid);
        if(current==null||"auto".equals(current.profile().path("source").asText())){
            var inferred=infer(uid,now);
            if(inferred==null&&current!=null&&"auto".equals(current.profile().path("source").asText()))db.update("DELETE FROM taste_profiles WHERE uid=?",uid);
            else if(inferred!=null)store(uid,inferred,now);
        }
        var out=json.createObjectNode();
        out.set("items",json.valueToTree(history(uid)));
        out.setAll(view(uid,now));
        return out;
    }
}

