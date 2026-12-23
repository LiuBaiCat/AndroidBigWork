package cn.scujj;

import com.fasterxml.jackson.databind.node.*;
import jakarta.servlet.http.HttpServletRequest;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import static cn.scujj.Catalog.check;

@RestController
@RequestMapping("/api/merchant")
class Merchants {
    private final Catalog catalog;
    private final Accounts accounts;
    private final JdbcTemplate db;
    Merchants(Catalog catalog,Accounts accounts,JdbcTemplate db){
        this.catalog=catalog;
        this.accounts=accounts;
        this.db=db;
    }

    @GetMapping
    Map<?,?> mine(HttpServletRequest req){
        long uid=accounts.me(req).id();
        var stores=db.query("SELECT venue,mode,menu,version FROM merchants WHERE uid=?",(r,i)->
            catalog.parse(r.getString(3)).put("place",r.getString(1)).put("mode",r.getString(2)).put("version",r.getInt(4)),uid);
        var claims=db.query("SELECT payload,status FROM posts WHERE category='claim' AND uid=? ORDER BY created DESC",
            (r,i)->catalog.parse(r.getString(1)).put("status",r.getString(2)),uid);
        return Map.of("stores",stores,"claims",claims);
    }

    @Transactional
    @PostMapping("/claim")
    public Map<?,?> claim(HttpServletRequest req,@RequestBody ObjectNode in){
        long uid=accounts.me(req).id();
        String place=catalog.field(in,"place",36);
        var venue=catalog.list(false).stream().filter(v->place.equals(v.path("id").asText())&&!v.path("demo").asBoolean())
            .findFirst().orElseThrow(()->new Problem(404,"请选择已审核的真实商家"));
        var data=catalog.json.createObjectNode().put("place",place).put("name",venue.path("name").asText())
            .put("location",venue.path("location").asText()).put("proof",catalog.field(in,"proof",200));
        check(db.queryForList("SELECT venue FROM merchants WHERE venue=? FOR UPDATE",place).isEmpty(),"商家已被认领");
        String key=Accounts.hash(("claim:"+uid+":"+place).getBytes(java.nio.charset.StandardCharsets.UTF_8));
        try{
            db.update("INSERT INTO posts(id,uid,category,payload,created,fingerprint) VALUES(?,?,'claim',?,?,?)",
                UUID.randomUUID().toString(),uid,data.toString(),System.currentTimeMillis(),key);
        }catch(org.springframework.dao.DuplicateKeyException e){throw new Problem(409,"申请正在审核");}
        return Map.of("ok",true);
    }

    @Transactional
    @PostMapping("/{place}/edit")
    public Map<?,?> edit(HttpServletRequest req,@PathVariable String place,@RequestBody ObjectNode in){
        long uid=accounts.me(req).id();
        var rows=db.queryForList("SELECT menu,version,mode FROM merchants WHERE venue=? AND uid=? FOR UPDATE",place,uid);
        if(rows.isEmpty())throw new Problem(403,"无权管理此商家");
        var row=rows.get(0);
        if(!row.get("version").equals(in.path("version").intValue()))throw new Problem(409,"菜单已变化，请重新打开商家中心");
        var menu=catalog.parse(row.get("menu").toString());
        var items=(ArrayNode)menu.get("items");
        String mode=row.get("mode").toString();
        String op=catalog.field(in,"op",10);
        if(op.equals("mode")){
            mode=catalog.field(in,"mode",8);
            check(Set.of("auto","open","closed").contains(mode),"营业状态无效");
        }else{
            String id=in.path("id").asText("");
            int index=0;
            while(index<items.size()&&!items.get(index).path("id").asText().equals(id))index++;
            if(!id.isEmpty())check(index<items.size(),"菜品不存在");
            if(op.equals("delete")){
                check(index<items.size(),"请选择菜品");
                items.remove(index);
            }else{
                check(op.equals("save")&&in.path("active").isBoolean(),"请检查菜品状态");
                var price=in.path("price");
                check(price.isNumber()&&price.asDouble()>0&&price.asDouble()<=999&&price.decimalValue().scale()<=2,"价格应在 0.01 到 999 元之间，最多两位小数");
                String name=catalog.field(in,"name",24);
                for(var m:items)check(!name.equals(m.path("name").asText())||id.equals(m.path("id").asText()),"菜名重复");
                var item=catalog.json.createObjectNode().put("id",id.isEmpty()?UUID.randomUUID().toString():id)
                    .put("name",name).put("category",catalog.field(in,"category",12)).put("taste",catalog.field(in,"taste",8))
                    .put("price",price.decimalValue()).put("active",in.get("active").booleanValue());
                if(id.isEmpty()){
                    check(items.size()<100,"菜单最多 100 道菜");
                    items.add(item);
                }else items.set(index,item);
            }
        }
        db.update("UPDATE merchants SET menu=?,mode=?,version=version+1 WHERE venue=?",menu.toString(),mode,place);
        return Map.of("ok",true);
    }
}
