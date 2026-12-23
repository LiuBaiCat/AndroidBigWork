package cn.scujj;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.servlet.http.HttpServletRequest;
import java.sql.PreparedStatement;
import java.sql.Statement;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import static cn.scujj.Catalog.check;

@RestController
@RequestMapping("/api")
class Subscriptions {
    static final String CHANNEL_NOTICE="当前仅提供应用内或前台刷新可见提醒，不是系统锁屏推送或后台实时推送。";
    static final String DEMO_NOTICE="营业变化由临时演示/模拟营业变化与用户现场反馈触发，不代表真实营业时段通知。";

    private final Accounts accounts;
    private final Catalog catalog;
    private final JdbcTemplate db;
    private final Rooms rooms;
    Subscriptions(Accounts accounts,Catalog catalog,JdbcTemplate db,Rooms rooms){
        this.accounts=accounts;this.catalog=catalog;this.db=db;this.rooms=rooms;
    }

    record Target(String type,String id,String place){}

    private Target target(String type,String id){
        check(Set.of("place","dish").contains(type),"关注类型无效");
        check(id.matches("[A-Za-z0-9_-]{1,64}"),"关注对象无效");
        if(type.equals("place")){
            check(placeExists(id),"地点不存在");
            return new Target(type,id,id);
        }
        String place=placeForDish(id);
        check(place!=null,"菜品不存在或暂未开放关注");
        return new Target(type,id,place);
    }
    private boolean placeExists(String id){
        if(catalog.samples.containsKey(id))return true;
        return catalog.published().stream().anyMatch(p->id.equals(p.path("id").asText()));
    }
    private String placeForDish(String id){
        for(var entry:catalog.samples.entrySet())if(entry.getValue().contains(id))return entry.getKey();
        return catalog.published().stream().filter(p->catalog.matches(p,id))
            .map(p->p.path("id").asText()).findFirst().orElse(null);
    }
    private String placeName(String place){
        return catalog.published().stream().filter(p->place.equals(p.path("id").asText()))
            .map(p->{
                String shop=p.path("shop").asText("").strip();
                return shop.isEmpty()?p.path("name").asText(place):shop;
            }).findFirst().orElse(place);
    }
    private List<Map<String,Object>> subscriptions(long uid){
        return db.query("SELECT target_type,target_id,place,created FROM subscriptions WHERE uid=? ORDER BY created DESC,target_type,target_id",
            (r,i)->{
                Map<String,Object> row=new LinkedHashMap<>();
                row.put("targetType",r.getString(1));row.put("targetId",r.getString(2));
                row.put("place",r.getString(3));row.put("created",r.getLong(4));return row;
            },uid);
    }
    private long subscriptionCount(long uid){
        Number count=db.queryForObject("SELECT COUNT(*) FROM subscriptions WHERE uid=?",Number.class,uid);
        return count==null?0:count.longValue();
    }
    private long unreadCount(long uid){
        Number count=db.queryForObject("SELECT COUNT(*) FROM notifications WHERE uid=? AND read_at IS NULL",Number.class,uid);
        return count==null?0:count.longValue();
    }
    private Map<String,Object> subscriptionResult(long uid,Target target,boolean subscribed,boolean changed){
        Map<String,Object> out=new LinkedHashMap<>();
        out.put("ok",true);out.put("subscribed",subscribed);out.put("changed",changed);
        out.put("targetType",target.type());out.put("targetId",target.id());out.put("place",target.place());
        out.put("total",subscriptionCount(uid));
        out.put("persistence","account");
        out.put("notice","登录账号关注会跨会话和跨设备恢复；游客在离线预览中只能保存本机关注，不接收提醒。");
        return out;
    }

    @GetMapping("/subscriptions")
    Map<String,Object> list(HttpServletRequest req){
        long uid=accounts.me(req).id();
        var rows=subscriptions(uid);
        Map<String,Object> out=new LinkedHashMap<>();
        out.put("items",rows);out.put("total",rows.size());
        out.put("persistence","account");
        out.put("notice","登录账号关注会跨会话和跨设备恢复；游客在离线预览中只能保存本机关注，不接收提醒。");
        return out;
    }

    @Transactional
    @PostMapping("/subscriptions")
    Map<String,Object> save(HttpServletRequest req,@RequestBody ObjectNode input){
        long uid=accounts.me(req).id();
        check(input.path("targetType").isTextual()&&input.path("targetId").isTextual(),"请检查关注对象");
        check(input.path("subscribed").isBoolean(),"请说明关注或取消关注");
        Target target=target(input.path("targetType").asText().strip(),input.path("targetId").asText().strip());
        boolean subscribe=input.get("subscribed").booleanValue();
        int changed;
        if(subscribe){
            long now=System.currentTimeMillis();
            changed=db.update("INSERT IGNORE INTO subscriptions(uid,target_type,target_id,place,created) VALUES(?,?,?,?,?)",
                uid,target.type(),target.id(),target.place(),now);
        }else{
            changed=db.update("DELETE FROM subscriptions WHERE uid=? AND target_type=? AND target_id=?",uid,target.type(),target.id());
        }
        return subscriptionResult(uid,target,subscribe,changed>0);
    }

    @Transactional
    @DeleteMapping("/subscriptions/{type}/{id}")
    Map<String,Object> remove(HttpServletRequest req,@PathVariable String type,@PathVariable String id){
        long uid=accounts.me(req).id();
        Target target=target(type,id);
        int changed=db.update("DELETE FROM subscriptions WHERE uid=? AND target_type=? AND target_id=?",uid,target.type(),target.id());
        return subscriptionResult(uid,target,false,changed>0);
    }

    @GetMapping("/notifications")
    @Transactional
    Map<String,Object> notifications(HttpServletRequest req){
        long uid=accounts.me(req).id();
        rooms.emitDueReminders(System.currentTimeMillis());
        List<Map<String,Object>> items=db.query(
            "SELECT id,target_type,target_id,place,event_id,state,reason,demo,created,read_at FROM notifications WHERE uid=? ORDER BY created DESC,id DESC LIMIT 200",
            (r,i)->{
                Map<String,Object> row=new LinkedHashMap<>();
                row.put("id",r.getLong("id"));row.put("targetType",r.getString("target_type"));row.put("targetId",r.getString("target_id"));
                row.put("place",r.getString("place"));row.put("eventId",r.getLong("event_id"));row.put("state",r.getString("state"));
                row.put("reason",r.getString("reason"));row.put("demo",r.getBoolean("demo"));row.put("created",r.getLong("created"));
                long readAt=r.getLong("read_at");boolean wasNull=r.wasNull();
                row.put("read",!wasNull);row.put("readAt",wasNull?null:readAt);return row;
            },uid);
        Map<String,Object> out=new LinkedHashMap<>();
        out.put("items",items);out.put("unreadCount",unreadCount(uid));
        out.put("channel","应用内前台提醒");out.put("mode","in-app-foreground");
        out.put("temporary",true);out.put("notice",CHANNEL_NOTICE+" "+DEMO_NOTICE);
        return out;
    }

    @Transactional
    @PostMapping("/notifications/read")
    Map<String,Object> read(HttpServletRequest req,@RequestBody(required=false) ObjectNode input){
        long uid=accounts.me(req).id();
        long now=System.currentTimeMillis();
        int changed;
        if(input!=null&&input.has("id")&&!input.get("id").isNull()){
            JsonNode idNode=input.get("id");
            check((idNode.isNumber()||idNode.isTextual())&&idNode.asLong()>0&&idNode.asLong()<=Long.MAX_VALUE,"提醒编号无效");
            long id=idNode.asLong();
            Integer owned=db.queryForObject("SELECT COUNT(*) FROM notifications WHERE id=? AND uid=?",Integer.class,id,uid);
            if(owned==null||owned==0)throw new Problem(404,"提醒不存在");
            changed=db.update("UPDATE notifications SET read_at=? WHERE id=? AND uid=? AND read_at IS NULL",now,id,uid);
        }else{
            changed=db.update("UPDATE notifications SET read_at=? WHERE uid=? AND read_at IS NULL",now,uid);
        }
        Map<String,Object> out=new LinkedHashMap<>();
        out.put("ok",true);out.put("changed",changed);out.put("unreadCount",unreadCount(uid));
        return out;
    }

    private String reason(String place,String state,String source){
        String via="demo".equals(source)?"演示触发":"用户现场反馈";
        String status="open".equals(state)?"恢复营业（已出摊）":"暂时收摊（已结束营业）";
        String text="临时演示/模拟营业变化："+via+"「"+placeName(place)+"」"+status+"。非真实营业时段通知，仅应用内前台可见。";
        return text.length()<=180?text:text.substring(0,180);
    }

    @Transactional
    public Map<String,Object> recordSignal(String place,String state,String source,boolean demo){
        check(place!=null&&place.matches("[A-Za-z0-9_-]{1,64}"),"地点无效");
        check(Set.of("open","closed").contains(state),"营业状态无效");
        check(placeExists(place),"地点不存在");
        long now=System.currentTimeMillis();
        db.update("INSERT IGNORE INTO place_status(place,state,updated) VALUES(?,?,?)",place,"unknown",now);
        var current=db.queryForList("SELECT state,event_id FROM place_status WHERE place=? FOR UPDATE",place);
        String previous=String.valueOf(current.get(0).get("state"));
        if(state.equals(previous)){
            Map<String,Object> unchanged=new LinkedHashMap<>();
            unchanged.put("changed",false);unchanged.put("notified",0);
            unchanged.put("place",place);unchanged.put("state",state);
            Object prior=current.get(0).get("event_id");
            Long priorId=prior instanceof Number?((Number)prior).longValue():null;
            unchanged.put("eventId",priorId);
            return unchanged;
        }
        KeyHolder keys=new GeneratedKeyHolder();
        db.update(connection->{
            PreparedStatement ps=connection.prepareStatement(
                "INSERT INTO status_events(place,state,source,demo,created) VALUES(?,?,?,?,?)",Statement.RETURN_GENERATED_KEYS);
            ps.setString(1,place);ps.setString(2,state);ps.setString(3,source);ps.setBoolean(4,demo);ps.setLong(5,now);
            return ps;
        },keys);
        Number generated=keys.getKey();
        long eventId=generated==null?0:generated.longValue();
        db.update("UPDATE place_status SET state=?,event_id=?,updated=? WHERE place=?",state,eventId,now,place);

        String message=reason(place,state,source);
        var rows=db.queryForList(
            "SELECT uid,target_type,target_id FROM subscriptions WHERE place=? ORDER BY uid,CASE target_type WHEN 'place' THEN 0 ELSE 1 END,target_id,created",place);
        Set<Long> notifiedUsers=new HashSet<>();
        int notified=0;
        for(var row:rows){
            long uid=((Number)row.get("uid")).longValue();
            if(!notifiedUsers.add(uid))continue;
            notified+=db.update(
                "INSERT IGNORE INTO notifications(uid,target_type,target_id,place,event_id,state,reason,demo,created,read_at) VALUES(?,?,?,?,?,?,?,?,?,NULL)",
                uid,row.get("target_type"),row.get("target_id"),place,eventId,state,message,demo,now);
        }
        Map<String,Object> out=new LinkedHashMap<>();
        out.put("changed",true);out.put("notified",notified);out.put("eventId",eventId);
        out.put("place",place);out.put("state",state);return out;
    }

    @Transactional
    @PostMapping("/subscriptions/demo-change")
    Map<String,Object> demoChange(HttpServletRequest req,@RequestBody ObjectNode input){
        accounts.me(req);
        check(input.path("place").isTextual()&&input.path("state").isTextual(),"请选择演示地点和状态");
        String place=input.path("place").asText().strip(),state=input.path("state").asText().strip();
        check(Set.of("open","closed").contains(state),"演示状态只能是 open 或 closed");
        Map<String,Object> out=new LinkedHashMap<>(recordSignal(place,state,"demo",true));
        out.put("demo",true);out.put("temporary",true);
        out.put("channel","应用内前台提醒");out.put("notice",DEMO_NOTICE+" "+CHANNEL_NOTICE);
        return out;
    }
}