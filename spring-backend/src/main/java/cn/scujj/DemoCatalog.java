package cn.scujj;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/demo-data")
class DemoCatalog {
    /*
     * 临时演示假数据：后端写死的菜品、价格、口味、营业时段和门牌占位图，
     * 仅用于课程演示与前端联调。待真实菜单、门牌照片和营业资料审核通过后，
     * 应整体替换为数据库真实数据，不能作为真实消费或导航依据。
     */
    record DemoDish(String id,String place,String name,int price,String taste,List<String> tags){}
    record DemoVenue(String name,List<List<Integer>> hours){}
    static final List<DemoDish> DISHES=List.of(
        new DemoDish("chicken","west","罗勒鸡肉饭",13,"咸香",List.of("鸡肉","鸡蛋","米饭")),
        new DemoDish("egg","west","家常蛋炒饭",9,"清淡",List.of("鸡蛋","米饭")),
        new DemoDish("fish","west","香煎鱼排饭",15,"咸香",List.of("鱼肉","米饭")),
        new DemoDish("beef","east","香辣牛肉面",14,"香辣",List.of("牛肉","辣椒","面食")),
        new DemoDish("tofu","east","香辣鲜虾饭",10,"香辣",List.of("虾","辣椒","米饭")),
        new DemoDish("soup","east","鲜虾溏心蛋面",12,"清淡",List.of("虾","鸡蛋","面食")),
        new DemoDish("salad","cafe","牛油果能量碗",16,"清淡",List.of("鸡蛋","玉米")),
        new DemoDish("corn","cafe","玉米时蔬沙拉",11,"清淡",List.of("玉米","胡萝卜")),
        new DemoDish("pork","stove","招牌烤排骨",15,"咸香",List.of("猪肉","鸡蛋","米饭")),
        new DemoDish("spicy","stove","香辣拌面",12,"香辣",List.of("辣椒","面食")),
        new DemoDish("wrap","cart","街角炸鸡柳",8,"咸香",List.of("鸡肉","面食")),
        new DemoDish("cake","cart","香辣土豆角",6,"香辣",List.of("辣椒","土豆"))
    );
    static final Map<String,DemoVenue> VENUES;
    static {
        var venues=new LinkedHashMap<String,DemoVenue>();
        venues.put("west",new DemoVenue("一食堂 · 家常饭",List.of(List.of(630,840),List.of(990,1200))));
        venues.put("east",new DemoVenue("二食堂 · 面食档",List.of(List.of(660,810),List.of(1020,1230))));
        venues.put("cafe",new DemoVenue("青柚轻食",List.of(List.of(450,1290))));
        venues.put("stove",new DemoVenue("东门小馆",List.of(List.of(600,1320))));
        venues.put("cart",new DemoVenue("晚风小摊",List.of(List.of(1020,1380))));
        venues.put("west2",new DemoVenue("一食堂 · 手工水饺",List.of(List.of(630,840),List.of(990,1200))));
        venues.put("east1",new DemoVenue("二食堂 · 蒸点铺",List.of(List.of(420,660))));
        VENUES=Collections.unmodifiableMap(venues);
    }
    private final ObjectMapper json;
    DemoCatalog(ObjectMapper json){this.json=json;}
    String demoPhoto(String id,String name){
        String svg="<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 640 420'>"+
            "<rect width='640' height='420' fill='#f8eadf'/>"+
            "<rect x='54' y='112' width='532' height='250' rx='22' fill='#fff8ef' stroke='#c9390e' stroke-width='10'/>"+
            "<rect x='84' y='44' width='472' height='86' rx='14' fill='#c9390e'/>"+
            "<text x='320' y='102' text-anchor='middle' font-size='42' font-family='sans-serif' fill='#fff'>DEMO · "+escape(id.toUpperCase())+"</text>"+
            "<text x='320' y='238' text-anchor='middle' font-size='34' font-family='sans-serif' fill='#71371b'>TEMP DEMO PHOTO</text>"+
            "<text x='320' y='288' text-anchor='middle' font-size='23' font-family='sans-serif' fill='#9c5a3a'>NOT A REAL STOREFRONT</text>"+
            "</svg>";
        return "data:image/svg+xml;base64,"+Base64.getEncoder().encodeToString(svg.getBytes(StandardCharsets.UTF_8));
    }
    String escape(String value){return value.replace("&","&amp;").replace("<","&lt;").replace(">","&gt;");}
    @GetMapping
    ObjectNode get(){
        var out=json.createObjectNode();
        out.put("temporary",true).put("notice","临时演示假数据：菜品、价格、口味、营业时段与门牌图均为写死样例，真实资料审核后替换。");
        ArrayNode dishes=out.putArray("dishes");
        for(var dish:DISHES){
            var item=dishes.addObject().put("id",dish.id()).put("place",dish.place()).put("name",dish.name())
                .put("price",dish.price()).put("taste",dish.taste());
            var tags=item.putArray("tags");for(String tag:dish.tags())tags.add(tag);
        }
        var venues=out.putObject("venues");
        for(var entry:VENUES.entrySet()){
            var venue=venues.putObject(entry.getKey());
            venue.put("name",entry.getValue().name());
            venue.set("hours",json.valueToTree(entry.getValue().hours()));
            venue.put("demoPhoto",demoPhoto(entry.getKey(),entry.getValue().name()));
            venue.put("photoLabel","临时演示门牌照片 · 非真实门店");
        }
        return out;
    }
}

