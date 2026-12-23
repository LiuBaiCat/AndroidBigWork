package cn.scujj;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.math.BigDecimal;
import java.util.*;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/combos")
class Combos {
    /*
     * 临时演示假数据：以下隐藏搭配、搭配理由和吃法提示均为课程演示与前端联调样例。
     * 菜名、价格和食材标签引用 DemoCatalog，待真实菜单与搭配资料上传审核后再替换。
     * 搭配只用于展示选餐灵感，不代表营养建议、真实配方或过敏原依据。
     */
    record ComboDef(
        String id,
        String title,
        String reason,
        String tip,
        String serving,
        List<String> dishIds,
        List<String> tags
    ) {}

    static final String NOTICE="临时演示搭配：组合菜名、价格、理由和搭配图片均为课程演示样例，不代表真实菜单、营养建议或过敏原依据。";
    static final String RULE="搭配只调整推荐顺序，不突破当前预算、口味、步行、忌口、营业和售罄筛选。";

    static final List<ComboDef> DEFS=List.of(
        new ComboDef("night-market","夜市双拼","炸鸡柳配香辣土豆角，一份咸香、一份酥辣，适合晚风小摊出摊时当夜宵。","先吃鸡柳再吃土豆角，不容易把炸物泡软。","1 人解馋",List.of("wrap","cake"),List.of("咸香","香辣","小食")),
        new ComboDef("egg-cake","清淡遇上香辣","家常蛋炒饭配香辣土豆角，清淡主食加一份辣味小食，跨窗口也能凑成完整一餐。","怕辣时请窗口少放辣椒，实际口味以出餐为准。","1 人份",List.of("egg","cake"),List.of("清淡","香辣","主食加小食")),
        new ComboDef("shrimp-crunch","鲜辣脆响","香辣鲜虾饭配香辣土豆角，两道香辣口味更集中，想吃重口时更容易选到。","两款都偏辣，不吃辣时不要选这一组。","1 人份",List.of("tofu","cake"),List.of("香辣","重口")),
        new ComboDef("egg-corn","蛋蔬清爽餐","家常蛋炒饭配玉米时蔬沙拉，一处热饭、一处清爽蔬菜，清淡口味的两窗口组合。","蛋炒饭含鸡蛋，时蔬沙拉含玉米和胡萝卜。","1 人份",List.of("egg","corn"),List.of("清淡","轻食")),
        new ComboDef("green-protein","轻食脆鸡组合","玉米时蔬沙拉配街角炸鸡柳，蔬菜和鸡肉搭配，口味一清一咸。","酱汁按自己的接受程度添加，样例食材不能替代实际配料表。","1 人份",List.of("corn","wrap"),List.of("清淡","咸香","轻食")),
        new ComboDef("warm-noodle","暖面配酥鸡","鲜虾溏心蛋面配街角炸鸡柳，一碗热汤面加一份酥脆小食，适合天气偏凉时。","汤面与炸物分开吃，口感更清楚。","1 人份",List.of("soup","wrap"),List.of("清淡","咸香","汤面")),
        new ComboDef("hearty-pork","烤肉配辣味薯角","招牌烤排骨配香辣土豆角，肉香加辣味小食，满足想吃肉和重口的时候。","排骨含猪肉，样例食材仅用于偏好筛选。","1 人份",List.of("pork","cake"),List.of("咸香","香辣","重口")),
        new ComboDef("classic-rice","一食堂双饭组","罗勒鸡肉饭配家常蛋炒饭，同在一食堂一楼，想一次尝两道主食时更方便。","两份都是饭，更适合两个人分享。","1–2 人分享",List.of("chicken","egg"),List.of("咸香","清淡","双主食")),
        new ComboDef("beef-shrimp","二食堂香辣局","香辣牛肉面加香辣鲜虾饭，同处二食堂二楼的香辣组合。","两份都是主食，适合两人或食量较大时分享。","1–2 人分享",List.of("beef","tofu"),List.of("香辣","双主食")),
        new ComboDef("avocado-chicken","牛油果脆鸡碗","牛油果能量碗配街角炸鸡柳，清爽与酥脆结合，适合想换换口味的时候。","能量碗含鸡蛋，忌口鸡蛋时不要选这一组。","1 人份",List.of("salad","wrap"),List.of("清淡","咸香","轻食")),
        new ComboDef("fish-corn","鱼排时蔬配","香煎鱼排饭配玉米时蔬沙拉，一份热饭加一份清爽蔬菜，口味不单调。","鱼排饭含鱼肉，时蔬沙拉含玉米和胡萝卜。","1 人份",List.of("fish","corn"),List.of("咸香","清淡","饭加菜"))
    );

    private static final Map<String, DemoCatalog.DemoDish> DISHES;
    static {
        var byId=new LinkedHashMap<String, DemoCatalog.DemoDish>();
        for(var dish:DemoCatalog.DISHES)byId.put(dish.id(),dish);
        DISHES=Collections.unmodifiableMap(byId);
    }

    private final ObjectMapper json;
    Combos(ObjectMapper json){this.json=json;}

    @GetMapping
    ObjectNode get(){
        var out=json.createObjectNode();
        out.put("temporary",true).put("notice",NOTICE).put("rule",RULE);
        ArrayNode items=out.putArray("items");
        for(var def:DEFS){
            var dishes=new ArrayList<DemoCatalog.DemoDish>();
            var places=new LinkedHashSet<String>();
            var total=BigDecimal.ZERO;
            boolean valid=true;
            for(String id:def.dishIds()){
                var dish=DISHES.get(id);
                if(dish==null){valid=false;break;}
                dishes.add(dish);places.add(dish.place());
                total=total.add(BigDecimal.valueOf(dish.price()));
            }
            if(!valid||dishes.size()<2)continue;
            var item=items.addObject();
            item.put("id",def.id()).put("title",def.title()).put("reason",def.reason())
                .put("tip",def.tip()).put("serving",def.serving())
                .put("totalPrice",total.stripTrailingZeros()).put("dishCount",dishes.size())
                .put("crossWindow",places.size()>1).put("demo",true);
            var dishIds=item.putArray("dishIds");
            for(var dish:dishes)dishIds.add(dish.id());
            var imageIds=item.putArray("imageDishIds");
            for(int i=0;i<Math.min(2,dishes.size());i++)imageIds.add(dishes.get(i).id());
            var tags=item.putArray("tags");
            for(String tag:def.tags())tags.add(tag);
        }
        return out;
    }
}
