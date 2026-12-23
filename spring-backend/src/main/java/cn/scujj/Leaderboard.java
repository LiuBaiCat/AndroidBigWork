package cn.scujj;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.servlet.http.HttpServletRequest;
import java.math.BigDecimal;
import java.util.*;
import static cn.scujj.Catalog.check;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
class Leaderboard {
    static final long DAY=86400000L;
    static final int MIN_SAMPLES=4,MIN_CONTRIBUTORS=2,MAX_ITEMS=10,MAX_PENDING=4;
    static final Set<String> PERIODS=Set.of("week","month");
    static final String METHOD="综合分 = 食评评分合计 + 收藏 × 2 + 现场反馈 × 0.5";

    record VenueInfo(String id,String name,String location,boolean demo){}
    record DishInfo(String id,String place,String name,BigDecimal price,String taste,boolean demo){}
    record Snapshot(Map<String,VenueInfo> venues,Map<String,DishInfo> dishes){}
    static class Stats {
        int favorites,reviews,ratingSum,queue,soldOut;
        final Set<Long> users=new HashSet<>();
        int signals(){return queue+soldOut;}
        int samples(){return favorites+reviews+signals();}
        int contributors(){return users.size();}
        double avgRating(){return reviews==0?0:(double)ratingSum/reviews;}
        double score(){return favorites*2.0+ratingSum+signals()*0.5;}
    }

    private final Accounts accounts;
    private final Catalog catalog;
    private final JdbcTemplate db;
    private final ObjectMapper json;

    Leaderboard(Accounts accounts,Catalog catalog,JdbcTemplate db,ObjectMapper json){
        this.accounts=accounts;this.catalog=catalog;this.db=db;this.json=json;
    }

    Snapshot snapshot(){
        var published=catalog.published();
        Map<String,VenueInfo> venues=new LinkedHashMap<>();
        for(var v:published){
            String id=v.path("id").asText("").strip();
            if(id.isEmpty())continue;
            String hall=v.path("hall").asText("").strip(),shop=v.path("shop").asText("").strip();
            String name=hall.isEmpty()?v.path("name").asText(id):hall+(shop.isEmpty()?"":" · "+shop);
            venues.put(id,new VenueInfo(id,name,v.path("location").asText(""),v.path("demo").asBoolean(false)));
        }
        Map<String,DishInfo> dishes=new LinkedHashMap<>();
        for(var d:DemoCatalog.DISHES)
            dishes.put(d.id(),new DishInfo(d.id(),d.place(),d.name(),BigDecimal.valueOf(d.price()),d.taste(),true));
        for(var v:published){
            String vid=v.path("id").asText("").strip();
            if(vid.isEmpty()||!venues.containsKey(vid))continue;
            boolean demo=v.path("demo").asBoolean(false);
            for(var item:v.path("menu")){
                if(!item.path("active").asBoolean(false))continue;
                String id=item.path("id").asText("").strip(),name=item.path("name").asText("").strip();
                if(id.isEmpty()||name.isEmpty())continue;
                JsonNode price=item.path("price");
                BigDecimal value=price.isNumber()?price.decimalValue():BigDecimal.ZERO;
                String taste=item.path("taste").asText("不限").strip();
                if(taste.isEmpty())taste="不限";
                dishes.put(id,new DishInfo(id,vid,name,value,taste,demo));
            }
            if(!v.path("menu").isArray()&&v.has("dish")){
                String name=v.path("dish").asText("").strip();
                if(!name.isEmpty()){
                    JsonNode price=v.path("price");
                    BigDecimal value=price.isNumber()?price.decimalValue():BigDecimal.ZERO;
                    dishes.put("menu-"+vid,new DishInfo("menu-"+vid,vid,name,value,"不限",demo));
                }
            }
        }
        return new Snapshot(venues,dishes);
    }

    String periodOf(String raw){
        String value=raw==null?"week":raw.strip().toLowerCase(Locale.ROOT);
        check(PERIODS.contains(value),"榜单周期无效");
        return value;
    }
    String label(String period){return "month".equals(period)?"近 30 天":"近 7 天";}
    int days(String period){return "month".equals(period)?30:7;}
    double round1(double value){return Math.round(value*10.0)/10.0;}

    @GetMapping("/leaderboard")
    ObjectNode leaderboard(@RequestParam(defaultValue="week") String period){
        String p=periodOf(period);
        long until=System.currentTimeMillis(),since=until-days(p)*DAY;
        Snapshot snapshot=snapshot();
        Map<String,Stats> stats=new HashMap<>();
        db.query("SELECT dish,uid,rating FROM review_events WHERE created>=? AND created<=?",r->{
            String dish=r.getString(1);
            if(!snapshot.dishes().containsKey(dish))return;
            Stats s=stats.computeIfAbsent(dish,k->new Stats());
            s.reviews++;s.ratingSum+=r.getInt(3);s.users.add(r.getLong(2));
        },since,until);
        db.query("SELECT dish,uid FROM dish_favorites WHERE created>=? AND created<=?",r->{
            String dish=r.getString(1);
            if(!snapshot.dishes().containsKey(dish))return;
            Stats s=stats.computeIfAbsent(dish,k->new Stats());
            s.favorites++;s.users.add(r.getLong(2));
        },since,until);
        db.query("SELECT dish,uid,kind FROM food_signals WHERE created>=? AND created<=? AND kind IN ('queue','soldout')",r->{
            String dish=r.getString(1);
            if(!snapshot.dishes().containsKey(dish))return;
            Stats s=stats.computeIfAbsent(dish,k->new Stats());
            if("queue".equals(r.getString(3)))s.queue++;else s.soldOut++;
            s.users.add(r.getLong(2));
        },since,until);

        List<Map.Entry<String,Stats>> ranked=new ArrayList<>(),pending=new ArrayList<>();
        int totalSamples=0,totalFavorites=0,totalReviews=0,totalSignals=0;
        Set<Long> allUsers=new HashSet<>();
        for(var entry:stats.entrySet()){
            Stats s=entry.getValue();
            totalSamples+=s.samples();totalFavorites+=s.favorites;totalReviews+=s.reviews;totalSignals+=s.signals();
            allUsers.addAll(s.users);
            if(s.samples()>=MIN_SAMPLES&&s.contributors()>=MIN_CONTRIBUTORS)ranked.add(entry);
            else if(s.samples()>0)pending.add(entry);
        }
        ranked.sort((a,b)->{
            int c=Double.compare(b.getValue().score(),a.getValue().score());
            if(c!=0)return c;
            c=Double.compare(b.getValue().avgRating(),a.getValue().avgRating());
            if(c!=0)return c;
            c=Integer.compare(b.getValue().contributors(),a.getValue().contributors());
            if(c!=0)return c;
            c=Integer.compare(b.getValue().reviews,a.getValue().reviews);
            return c!=0?c:a.getKey().compareTo(b.getKey());
        });
        pending.sort((a,b)->{
            int c=Integer.compare(b.getValue().samples(),a.getValue().samples());
            if(c!=0)return c;
            c=Integer.compare(b.getValue().contributors(),a.getValue().contributors());
            if(c!=0)return c;
            return a.getKey().compareTo(b.getKey());
        });

        ObjectNode out=json.createObjectNode();
        out.put("period",p).put("label",label(p)).put("days",days(p)).put("since",since).put("until",until)
           .put("sufficient",!ranked.isEmpty()).put("method",METHOD)
           .put("scope","统计"+label(p)+"内新增收藏、食评评分与排队/售罄反馈");
        out.putObject("threshold").put("samples",MIN_SAMPLES).put("contributors",MIN_CONTRIBUTORS);
        out.putObject("summary").put("totalSamples",totalSamples).put("totalContributors",allUsers.size())
           .put("totalFavorites",totalFavorites).put("totalReviews",totalReviews).put("totalSignals",totalSignals)
           .put("qualifiedDishes",ranked.size());
        String notice="";
        if(ranked.isEmpty()){
            notice=totalSamples==0
                ?"最近 "+days(p)+" 天还没有榜单样本。写食评、收藏菜品或反馈排队与售罄后，这里会自动更新。"
                :"最近 "+days(p)+" 天已有 "+totalSamples+" 条样本、"+allUsers.size()+" 人参与，但每道菜还需至少 "+MIN_SAMPLES+" 条样本且 "+MIN_CONTRIBUTORS+" 人参与才能上榜。";
        }
        out.put("notice",notice);
        ArrayNode items=out.putArray("items");
        for(int i=0;i<Math.min(ranked.size(),MAX_ITEMS);i++){
            var entry=ranked.get(i);
            DishInfo dish=snapshot.dishes().get(entry.getKey());
            items.add(itemNode(entry.getKey(),dish,snapshot.venues().get(dish.place()),entry.getValue(),i+1));
        }
        ArrayNode pendingOut=out.putArray("pending");
        for(int i=0;i<Math.min(pending.size(),MAX_PENDING);i++){
            var entry=pending.get(i);
            DishInfo dish=snapshot.dishes().get(entry.getKey());
            pendingOut.add(itemNode(entry.getKey(),dish,snapshot.venues().get(dish.place()),entry.getValue(),0));
        }
        return out;
    }

    ObjectNode itemNode(String id,DishInfo dish,VenueInfo venue,Stats stats,int rank){
        ObjectNode item=json.createObjectNode();
        if(rank>0)item.put("rank",rank);
        item.put("dish",id).put("name",dish.name()).put("price",dish.price()).put("taste",dish.taste());
        item.put("placeId",dish.place()).put("place",venue==null?dish.place():venue.name())
            .put("location",venue==null?"":venue.location())
            .put("demo",dish.demo()||(venue!=null&&venue.demo()));
        item.put("score",round1(stats.score())).put("samples",stats.samples()).put("contributors",stats.contributors())
            .put("favorites",stats.favorites).put("reviews",stats.reviews).put("avgRating",round1(stats.avgRating()))
            .put("signals",stats.signals()).put("queueSignals",stats.queue).put("soldOutSignals",stats.soldOut);
        return item;
    }

    @GetMapping("/favorites")
    Map<String,Object> favorites(HttpServletRequest req){
        long uid=accounts.me(req).id();
        List<String> items=db.query("SELECT dish FROM dish_favorites WHERE uid=? ORDER BY created DESC,dish",
            (r,i)->r.getString(1),uid);
        return Map.of("items",items);
    }

    @PostMapping("/favorites")
    @Transactional
    Map<String,Object> favorite(HttpServletRequest req,@RequestBody ObjectNode input){
        long uid=accounts.me(req).id();
        String dish=catalog.field(input,"dish",48);
        check(catalog.visibleDish(dish),"请选择有效菜品");
        check(input.path("favorited").isBoolean(),"收藏状态无效");
        boolean on=input.path("favorited").asBoolean();
        if(on)db.update("INSERT IGNORE INTO dish_favorites(uid,dish,created) VALUES(?,?,?)",uid,dish,System.currentTimeMillis());
        else db.update("DELETE FROM dish_favorites WHERE uid=? AND dish=?",uid,dish);
        return Map.of("ok",true,"dish",dish,"favorited",on);
    }
}