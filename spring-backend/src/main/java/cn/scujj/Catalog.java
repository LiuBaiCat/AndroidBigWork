package cn.scujj;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.*;
import java.time.LocalTime;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
class Catalog {
    final JdbcTemplate db;
    final ObjectMapper json;
    final Map<String,List<String>> samples=Map.of(
        "west",List.of("chicken","egg","fish"),"east",List.of("beef","tofu","soup"),
        "cafe",List.of("salad","corn"),"stove",List.of("pork","spicy"),
        "cart",List.of("wrap","cake"),"west2",List.of(),"east1",List.of());
    Catalog(JdbcTemplate db,ObjectMapper json){this.db=db;this.json=json;}
    static void check(boolean ok,String message){if(!ok)throw new Problem(400,message);}
    static boolean validPoint(JsonNode pos){
        return pos!=null&&pos.isArray()&&pos.size()==2&&pos.get(0).isNumber()&&pos.get(1).isNumber()
            &&pos.get(0).asDouble()>=0&&pos.get(0).asDouble()<=1&&pos.get(1).asDouble()>=0&&pos.get(1).asDouble()<=1;
    }
    ObjectNode parse(String text){
        try{return (ObjectNode)json.readTree(text);}
        catch(Exception ex){throw new IllegalStateException(ex);}
    }
    List<ObjectNode> list(boolean lock){
        return db.query("SELECT * FROM venues ORDER BY created"+(lock?" FOR UPDATE":""),(r,i)->{
            var p=parse(r.getString("payload")).put("revision",r.getInt("revision"));
            if(p.has("at") && System.currentTimeMillis()-p.path("at").asLong()>=1800000)p.remove("campusPoint");
            if(!validPoint(p.path("campusPoint")))p.remove("campusPoint");
            p.remove("gcj02");
            return p;
        });
    }
    List<ObjectNode> published(){
        var all=list(false);
        Map<String,ObjectNode> index=new HashMap<>();
        for(var v:all)index.put(v.path("id").asText(),v);
        db.query("SELECT venue,mode,menu FROM merchants",r->{
            var v=index.get(r.getString(1));
            if(v==null)return;
            v.remove(List.of("dish","price"));
            var menu=v.put("mode",r.getString(2)).putArray("menu");
            for(var m:parse(r.getString(3)).path("items"))if(m.path("active").asBoolean())menu.add(m);
        });
        return all;
    }
    void bind(String place,long uid){
        var rows=db.query("SELECT payload FROM venues WHERE id=? FOR UPDATE",(r,i)->parse(r.getString(1)),place);
        check(rows.size()==1&&!rows.get(0).path("demo").asBoolean(),"只能认领真实商家");
        var v=rows.get(0);
        var menu=json.createObjectNode();
        var items=menu.putArray("items");
        if(v.has("dish"))items.addObject().put("id","menu-"+place).put("name",v.path("dish").asText())
            .put("price",v.path("price").decimalValue()).put("active",true).put("taste","未标注").put("category","招牌");
        try{db.update("INSERT INTO merchants(venue,uid,menu) VALUES(?,?,?)",place,uid,menu.toString());}
        catch(org.springframework.dao.DuplicateKeyException e){throw new Problem(409,"该商家已被认领，请驳回其余申请");}
    }
    boolean matches(ObjectNode p,String id){
        if(id.isEmpty())return true;
        if(p.has("dish")&&id.equals("menu-"+p.path("id").asText()))return true;
        for(var m:p.path("menu"))if(id.equals(m.path("id").asText()))return true;
        return false;
    }
    boolean visibleDish(String id){
        return samples.values().stream().anyMatch(list->list.contains(id))||published().stream().anyMatch(p->matches(p,id));
    }
    boolean dish(String place,String dish){
        if(samples.containsKey(place))return dish.isEmpty()||samples.get(place).contains(dish);
        return published().stream().anyMatch(p->place.equals(p.path("id").asText()) &&
            matches(p,dish));
    }
    String field(JsonNode in,String key,int max){
        String s=in.path(key).asText("").strip();
        check(in.path(key).isTextual()&&!s.isEmpty()&&s.length()<=max&&!s.matches("(?s).*[\\p{Cntrl}<>].*"),"请检查名称、位置或说明");
        return s;
    }
    int number(JsonNode in,String key,int max){
        int n=in.path(key).asInt();
        check(in.path(key).isInt()&&n>=1&&n<=max,"请检查楼层或步行时间");
        return n;
    }
    int minutes(String s){
        check(s.matches("([01][0-9]|2[0-3]):[0-5][0-9]"),"请检查时间");
        return LocalTime.parse(s).toSecondOfDay()/60;
    }
    ObjectNode target(List<ObjectNode> all,ObjectNode edit){
        var p=all.stream().filter(v->v.path("id").equals(edit.get("target"))).findFirst()
            .orElseThrow(()->new Problem(404,"商家不存在"));
        check(!p.path("demo").asBoolean(),"请新增真实商家"); check(p.path("revision").equals(edit.get("revision")),"位置已更新，请刷新");
        return p;
    }
    ObjectNode validate(ObjectNode in){
        var pos=in.path("campusPoint");
        check(validPoint(pos),"请选择校园局部区域");
        var out=json.createObjectNode();
        out.set("campusPoint",pos);
        if(in.hasNonNull("target")){
            target(list(false),in);
            return out.put("target",field(in,"target",36)).put("revision",in.path("revision").asInt()).put("reason",field(in,"reason",80));
        }
        String kind=field(in,"kind",8);
        check(Set.of("食堂窗口","校内店铺","校外商家","流动摊位").contains(kind),"商家类型有误");
        out.put("kind",kind).put("name",field(in,"name",24));
        if(kind.equals("食堂窗口")){
            String hall=field(in,"hall",24),no=field(in,"number",8);
            int floor=number(in,"floor",10);
            out.put("hall",hall).put("floor",floor).put("number",no).put("location",hall+" · "+floor+" 楼 · "+no+" 号窗口");
        }else out.put("location",field(in,"location",48));
        if(!in.path("dish").asText("").isBlank()){
            var price=in.path("price");
            check(price.isNumber()&&price.asDouble()>0&&price.asDouble()<=999&&price.decimalValue().scale()<=2,"请检查价格");
            out.put("dish",field(in,"dish",24)).set("price",price);
        }
        if(in.hasNonNull("mins"))out.put("mins",number(in,"mins",120));
        var hours=out.putArray("hours");
        if(!in.path("start").asText("").isEmpty()||!in.path("end").asText("").isEmpty()){
            int start=minutes(in.path("start").asText()),end=minutes(in.path("end").asText());
            check(start<end,"结束时间应晚于开始时间");
            hours.addArray().add(start).add(end);
        }
        return out;
    }
    void publish(String id,ObjectNode edit,long created){
        check(validPoint(edit.path("campusPoint")),"旧投稿缺少校园位置，请驳回后重新提交");
        var all=list(true);
        boolean update=edit.has("target");
        var p=update?target(all,edit):edit.put("id",id);
        p.remove("source");
        if("流动摊位".equals(p.path("kind").asText())){
            check(System.currentTimeMillis()-created<1800000,"摊位位置已过期");
            p.put("at",created);
        }
        for(var v:all){
            if(v.path("demo").asBoolean()) continue; boolean same=p.has("hall")&&p.get("hall").equals(v.get("hall"));
            if(update){
                if(same||v==p){
                    v.set("campusPoint",edit.get("campusPoint"));
                    db.update("UPDATE venues SET payload=?, revision=revision+1 WHERE id=?",v.toString(),v.get("id").asText());
                }
            }else if(same){
                check(!p.get("floor").equals(v.get("floor"))||!p.get("number").equals(v.get("number")),"窗口重复");
                p.set("campusPoint",v.get("campusPoint"));
            }else check(!p.get("name").equals(v.get("name"))||!p.get("location").equals(v.get("location")),"地点重复");
        }
        if(!update)db.update("INSERT INTO venues VALUES(?,?,1,?)",id,p.toString(),created);
    }
}

