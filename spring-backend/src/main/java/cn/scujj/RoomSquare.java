package cn.scujj;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.servlet.http.HttpServletRequest;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.*;
import static cn.scujj.Catalog.check;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

/**
 * 饭搭子 2.0 二期：公开约饭广场、申请审批、成员移出、举报和管理员处置。
 * 公开接口只暴露 UUID 房卡摘要，房间码、成员、偏好明细、联系方式、动态与申请列表均不离开成员接口。
 */
@RestController
@RequestMapping("/api")
class RoomSquare {
    static final int MAX_PENDING_APPLICATIONS=3;
    static final int MAX_PUBLISHED_ROOMS=2;
    static final int ROOM_CAPACITY=5;
    static final int MAX_TAGS=4;
    static final int DEFAULT_PAGE_SIZE=20;
    static final int MAX_PAGE_SIZE=50;
    static final List<String> TAGS=List.of("清淡","咸香","香辣","预算友好","快速解决","轻松聚餐","尝鲜探索","食堂拼饭","课后小聚");
    static final List<String> AREAS=List.of("一食堂","二食堂","杏坛广场","校车站","图书馆","东门","后街");
    static final List<String> PERIODS=List.of("morning","lunch","afternoon","evening");
    static final Map<String,String> PERIOD_LABELS=Map.of(
        "morning","早间 00:00–10:30","lunch","午间 10:30–14:30",
        "afternoon","下午 14:30–17:30","evening","晚间 17:30–24:00");
    static final Map<String,String> AREA_BY_POINT=Map.of(
        "一食堂门口","一食堂","二食堂门口","二食堂","杏坛广场","杏坛广场",
        "校车站","校车站","图书馆南侧","图书馆","东门","东门","后街入口","后街");
    static final Map<String,String> REPORT_LABELS=Map.of(
        "fake","虚假或误导性约饭信息","harassment","骚扰或不当内容",
        "spam","广告或重复刷屏","offsite","诱导站外联系或安全风险","other","其他违反社区秩序");
    private static final ZoneId ZONE=ZoneId.of("Asia/Shanghai");
    private static final Set<String> PUBLIC_ACTIVE=Set.of("active","full");
    private static final String LISTING_COLUMNS="id,room_code,host_uid,host_name,status,area,meet_at,meet_point,member_count,budget_min,budget_max,tags,published_at,created,updated,closed_reason";
    private static final String APPLICATION_COLUMNS="id,listing_id,room_code,uid,username,prefs,status,resolution,created,updated,decided_by,decided_at";

    private final Accounts accounts;
    private final JdbcTemplate db;
    private final ObjectMapper json;

    record Listing(String id,String roomCode,long hostUid,String hostName,String status,String area,long meetAt,String meetPoint,
                   int memberCount,int budgetMin,int budgetMax,String tags,long publishedAt,long created,long updated,String closedReason) {}
    record Application(long id,String listingId,String roomCode,long uid,String username,String prefs,String status,String resolution,
                       long created,long updated,Long decidedBy,Long decidedAt) {}
    record RoomRow(String payload,int revision,long created,long updated,long expires) {}
    record Snapshot(String hostName,String area,long meetAt,String meetPoint,int memberCount,int budgetMin,int budgetMax) {}
    record Pending(long id,long uid) {}
    record Cursor(long meetAt,long publishedAt,String id) {}

    RoomSquare(Accounts accounts,JdbcTemplate db,ObjectMapper json){
        this.accounts=accounts;this.db=db;this.json=json;
    }

    ObjectNode parse(String data){
        try{return (ObjectNode)json.readTree(data);}
        catch(Exception ex){throw new IllegalStateException(ex);}
    }
    String roomCode(String raw){
        String code=raw==null?"":raw.strip().toUpperCase(Locale.ROOT);
        check(code.matches("[A-HJ-NP-Z2-9]{6}"),"房间码是 6 位字母和数字");
        return code;
    }
    String listingId(String raw){
        String id=raw==null?"":raw.strip().toLowerCase(Locale.ROOT);
        check(id.matches("[a-f0-9-]{36}"),"公开房卡编号无效");
        return id;
    }
    long numericId(String raw,String message){
        try{
            long id=Long.parseLong(raw==null?"":raw.trim());
            check(id>0,message);
            return id;
        }catch(NumberFormatException ex){throw new Problem(400,message);}
    }
    Long nullableLong(ResultSet r,String column)throws SQLException{
        long value=r.getLong(column);
        return r.wasNull()?null:value;
    }
    Listing mapListing(ResultSet r,int index)throws SQLException{
        return new Listing(r.getString("id"),r.getString("room_code"),r.getLong("host_uid"),r.getString("host_name"),
            r.getString("status"),r.getString("area"),r.getLong("meet_at"),r.getString("meet_point"),
            r.getInt("member_count"),r.getInt("budget_min"),r.getInt("budget_max"),r.getString("tags"),
            r.getLong("published_at"),r.getLong("created"),r.getLong("updated"),r.getString("closed_reason"));
    }
    Application mapApplication(ResultSet r,int index)throws SQLException{
        return new Application(r.getLong("id"),r.getString("listing_id"),r.getString("room_code"),r.getLong("uid"),
            r.getString("username"),r.getString("prefs"),r.getString("status"),r.getString("resolution"),
            r.getLong("created"),r.getLong("updated"),nullableLong(r,"decided_by"),nullableLong(r,"decided_at"));
    }
    Listing listingById(String id,boolean lock){
        var rows=db.query("SELECT "+LISTING_COLUMNS+" FROM room_listings WHERE id=?"+(lock?" FOR UPDATE":""),this::mapListing,id);
        return rows.isEmpty()?null:rows.get(0);
    }
    Listing listingByCode(String code,boolean lock){
        var rows=db.query("SELECT "+LISTING_COLUMNS+" FROM room_listings WHERE room_code=?"+(lock?" FOR UPDATE":""),this::mapListing,code);
        return rows.isEmpty()?null:rows.get(0);
    }
    Application applicationById(long id,boolean lock){
        var rows=db.query("SELECT "+APPLICATION_COLUMNS+" FROM room_applications WHERE id=?"+(lock?" FOR UPDATE":""),this::mapApplication,id);
        return rows.isEmpty()?null:rows.get(0);
    }
    RoomRow roomRow(String code,boolean lock){
        var rows=db.query("SELECT payload,revision,created,updated,expires FROM rooms WHERE code=?"+(lock?" FOR UPDATE":""),
            (r,i)->new RoomRow(r.getString(1),r.getInt(2),r.getLong(3),r.getLong(4),r.getLong(5)),code);
        return rows.isEmpty()?null:rows.get(0);
    }
    boolean roomCodeExists(String code){
        Number count=db.queryForObject("SELECT COUNT(*) FROM room_listings WHERE room_code=?",Number.class,code);
        return count!=null&&count.longValue()>0;
    }
    ObjectNode roomMember(ObjectNode room,long uid){
        for(var raw:room.path("members"))if(raw instanceof ObjectNode member&&member.path("id").asLong()==uid)return member;
        return null;
    }
    RoomSummary roomState(ObjectNode room){
        long host=room.path("host").asLong();String hostName="房主";int count=0,min=Integer.MAX_VALUE,max=Integer.MIN_VALUE;
        for(var raw:room.path("members")){
            if(!(raw instanceof ObjectNode m))continue;
            count++;
            if(m.path("id").asLong()==host){String name=m.path("username").asText("").strip();if(!name.isEmpty())hostName=name;}
            int budget=m.path("prefs").path("budget").asInt(0);
            if(budget>0){min=Math.min(min,budget);max=Math.max(max,budget);}
        }
        if(count==0){min=0;max=0;}else if(min==Integer.MAX_VALUE){min=0;max=0;}
        String point=room.path("meetPoint").asText("");
        return new RoomSummary(hostName,AREA_BY_POINT.getOrDefault(point,"其他"),room.path("meetAt").asLong(),point,count,min,max);
    }
    record RoomSummary(String hostName,String area,long meetAt,String meetPoint,int memberCount,int budgetMin,int budgetMax){}
    Snapshot snapshot(ObjectNode room){
        var s=roomState(room);
        return new Snapshot(s.hostName(),s.area(),s.meetAt(),s.meetPoint(),s.memberCount(),s.budgetMin(),s.budgetMax());
    }
    boolean sameSnapshot(Listing l,Snapshot s){
        return Objects.equals(l.hostName(),s.hostName())&&Objects.equals(l.area(),s.area())&&l.meetAt()==s.meetAt()
            &&Objects.equals(l.meetPoint(),s.meetPoint())&&l.memberCount()==s.memberCount()
            &&l.budgetMin()==s.budgetMin()&&l.budgetMax()==s.budgetMax();
    }
    String periodOf(long meetAt){
        LocalTime time=Instant.ofEpochMilli(meetAt).atZone(ZONE).toLocalTime();
        int minute=time.getHour()*60+time.getMinute();
        if(minute<630)return "morning";
        if(minute<870)return "lunch";
        if(minute<1050)return "afternoon";
        return "evening";
    }
    String tagsJson(List<String> tags){
        ArrayNode array=json.createArrayNode();for(String tag:tags)array.add(tag);return array.toString();
    }
    List<String> tagsList(String raw){
        List<String> out=new ArrayList<>();
        try{
            JsonNode node=json.readTree(raw);
            if(node!=null&&node.isArray())for(JsonNode item:node)if(item.isTextual())out.add(item.asText());
        }catch(Exception ignored){}
        return out;
    }
    List<String> normalizeTags(JsonNode node){
        check(node!=null&&node.isArray(),"请选择公开约饭标签");
        List<String> out=new ArrayList<>();
        for(JsonNode item:node){
            check(item.isTextual(),"约饭标签格式无效");
            String tag=item.asText().strip();
            check(TAGS.contains(tag),"约饭标签不在允许范围内");
            if(!out.contains(tag))out.add(tag);
        }
        check(!out.isEmpty()&&out.size()<=MAX_TAGS,"请选择 1 到 "+MAX_TAGS+" 个约饭标签");
        return out;
    }
    Map<String,Object> publicCard(Listing l){
        String period=periodOf(l.meetAt());
        Map<String,Object> out=new LinkedHashMap<>();
        out.put("id",l.id());out.put("hostName",l.hostName());out.put("meetAt",l.meetAt());
        out.put("area",l.area());out.put("period",period);out.put("periodLabel",PERIOD_LABELS.get(period));
        out.put("memberCount",l.memberCount());out.put("slotsLeft",Math.max(0,ROOM_CAPACITY-l.memberCount()));
        out.put("budgetMin",l.budgetMin());out.put("budgetMax",l.budgetMax());out.put("tags",tagsList(l.tags()));
        out.put("publishedAt",l.publishedAt());
        return out;
    }
    String listingStatusText(Listing l){
        return switch(l.status()){
            case "active"->"公开招募中";
            case "full"->"已满员，自动下架";
            case "withdrawn"->"已停止招募";
            case "decided"->"已拍板，停止招募";
            case "closed"->"ended".equals(l.closedReason())?"房间已结束":"公开招募已结束";
            case "expired"->"房间已过期";
            case "blocked"->"已被管理员下架";
            default->"状态未知";
        };
    }
    Map<String,Object> listingCardWithStatus(Listing l){
        Map<String,Object> out=publicCard(l);
        out.put("status",l.status());out.put("statusText",listingStatusText(l));out.put("updated",l.updated());
        if(l.closedReason()!=null)out.put("closedReason",l.closedReason());
        return out;
    }
    String applicationStatusText(Application a,Listing l,boolean roomActive){
        if("approved".equals(a.status()))return roomActive?"已通过，可进入房间":"已通过，房间已结束";
        return switch(a.status()){
            case "pending"->"待房主处理";
            case "rejected"->"房主已婉拒";
            case "withdrawn"->"已撤回申请";
            case "removed"->"已被房主移出";
            case "left"->"已退出饭局";
            case "full"->"已满员，申请自动结束";
            case "expired"->"饭局已过期，申请自动结束";
            case "closed"->switch(a.resolution()==null?"":a.resolution()){
                case "withdrawn"->"房主已停止招募";
                case "blocked"->"公开房卡已下架";
                case "decided"->"房主已拍板，申请自动结束";
                case "ended"->"房间已结束";
                default->"申请已结束";
            };
            default->"状态更新";
        };
    }
    boolean isActiveMember(String code,long uid,long now){
        RoomRow row=roomRow(code,false);
        if(row==null||now>=row.expires())return false;
        ObjectNode room=parse(row.payload());
        return !room.path("closed").asBoolean()&&roomMember(room,uid)!=null;
    }
    Map<String,Object> applicationView(Application a,Listing l,boolean roomActive,boolean includePrefs){
        boolean active="approved".equals(a.status());
        Map<String,Object> out=new LinkedHashMap<>();
        out.put("id",a.id());out.put("status",a.status());out.put("resolution",a.resolution());
        out.put("statusText",applicationStatusText(a,l,roomActive));out.put("created",a.created());out.put("updated",a.updated());
        out.put("roomActive",roomActive);out.put("listing",listingCardWithStatus(l));
        if(includePrefs)out.put("prefs",parse(a.prefs()));
        if(active&&roomActive)out.put("roomCode",a.roomCode());
        return out;
    }
    ObjectNode roomListingInfo(String code){
        Listing l=listingByCode(code,false);
        if(l==null)return null;
        ObjectNode out=json.createObjectNode();
        out.put("id",l.id()).put("status",l.status()).put("statusText",listingStatusText(l))
            .put("area",l.area()).put("meetAt",l.meetAt()).put("meetPoint",l.meetPoint())
            .put("memberCount",l.memberCount()).put("slotsLeft",Math.max(0,ROOM_CAPACITY-l.memberCount()))
            .put("budgetMin",l.budgetMin()).put("budgetMax",l.budgetMax()).put("updated",l.updated());
        out.set("tags",json.valueToTree(tagsList(l.tags())));
        out.put("sharedToFeed",PUBLIC_ACTIVE.contains(l.status())&&isShared(l.id()));
        if(l.closedReason()!=null)out.put("closedReason",l.closedReason());
        return out;
    }
    void updateListingState(Listing l,Snapshot s,String status,String closedReason,long now){
        if(closedReason==null){
            db.update("UPDATE room_listings SET status=?,closed_reason=NULL,host_name=?,area=?,meet_at=?,meet_point=?,member_count=?,budget_min=?,budget_max=?,updated=? WHERE id=?",
                status,s.hostName(),s.area(),s.meetAt(),s.meetPoint(),s.memberCount(),s.budgetMin(),s.budgetMax(),now,l.id());
        }else{
            db.update("UPDATE room_listings SET status=?,closed_reason=?,host_name=?,area=?,meet_at=?,meet_point=?,member_count=?,budget_min=?,budget_max=?,updated=? WHERE id=?",
                status,closedReason,s.hostName(),s.area(),s.meetAt(),s.meetPoint(),s.memberCount(),s.budgetMin(),s.budgetMax(),now,l.id());
        }
    }
    long recordNoticeEvent(String code,String listingId,String kind,Long actorUid,Long subjectUid,long now){
        KeyHolder keys=new GeneratedKeyHolder();
        db.update(connection->{
            PreparedStatement ps=connection.prepareStatement(
                "INSERT INTO room_notice_events(room_code,listing_id,kind,actor_uid,subject_uid,created) VALUES(?,?,?,?,?,?)",
                Statement.RETURN_GENERATED_KEYS);
            ps.setString(1,code);
            if(listingId==null)ps.setNull(2,java.sql.Types.CHAR);else ps.setString(2,listingId);
            ps.setString(3,kind);
            if(actorUid==null)ps.setNull(4,java.sql.Types.BIGINT);else ps.setLong(4,actorUid);
            if(subjectUid==null)ps.setNull(5,java.sql.Types.BIGINT);else ps.setLong(5,subjectUid);
            ps.setLong(6,now);
            return ps;
        },keys);
        Number id=keys.getKey();
        return id==null?0:id.longValue();
    }
    String safeReason(String reason){
        String text=reason==null?"应用内提醒":reason;
        return text.length()<=180?text:text.substring(0,180);
    }
    int notifySquare(long uid,long eventId,String listingId,String state,String reason,long now){
        return db.update("INSERT IGNORE INTO notifications(uid,target_type,target_id,place,event_id,state,reason,demo,created,read_at) VALUES(?,?,?,?,?,?,?,FALSE,?,NULL)",
            uid,"square",listingId,"square:"+listingId,eventId,state,safeReason(reason),now);
    }
    int notifyRoom(long uid,long eventId,String code,String state,String reason,long now){
        return db.update("INSERT IGNORE INTO notifications(uid,target_type,target_id,place,event_id,state,reason,demo,created,read_at) VALUES(?,?,?,?,?,?,?,FALSE,?,NULL)",
            uid,"room",code,"room:"+code,eventId,state,safeReason(reason),now);
    }
    String finalReason(String resolution){
        return switch(resolution){
            case "full"->"该饭局已满员，未处理申请已自动结束。可在「我的约饭」查看其他状态。";
            case "withdrawn"->"房主已停止招募并撤回公开房卡，未处理申请已自动结束。";
            case "blocked"->"该公开房卡已被管理员下架，未处理申请已自动结束。";
            case "decided"->"房主已拍板，未处理申请已自动结束。";
            case "ended"->"房主已结束房间，未处理申请已自动结束。";
            case "expired"->"饭局已过期，未处理申请已自动结束。";
            default->"申请已结束。";
        };
    }
    String notificationState(String resolution){
        return switch(resolution){
            case "withdrawn","blocked"->"unpublished";
            default->resolution;
        };
    }
    int finalizePending(String listingId,String status,String resolution,String reason,long now){
        Listing l=listingById(listingId,false);
        if(l==null)return 0;
        var pending=db.query("SELECT id,uid FROM room_applications WHERE listing_id=? AND status='pending' ORDER BY id",(r,i)->new Pending(r.getLong(1),r.getLong(2)),listingId);
        if(pending.isEmpty())return 0;
        int changed=db.update("UPDATE room_applications SET status=?,resolution=?,updated=? WHERE listing_id=? AND status='pending'",status,resolution,now,listingId);
        if(changed<=0)return 0;
        long eventId=recordNoticeEvent(l.roomCode(),l.id(),"application-"+resolution,null,null,now);
        for(Pending item:pending)notifySquare(item.uid(),eventId,l.id(),notificationState(resolution),reason,now);
        return changed;
    }

    // 由 Rooms 的房间事务在状态变化后调用，保持房间与公开卡片一致。
    void afterMemberJoined(ObjectNode room,long now){
        String code=room.path("code").asText("");
        Listing l=listingByCode(code,false);
        if(l==null||!PUBLIC_ACTIVE.contains(l.status()))return;
        Snapshot s=snapshot(room);
        String next=s.memberCount()>=ROOM_CAPACITY?"full":("full".equals(l.status())?"active":l.status());
        updateListingState(l,s,next,null,now);
        if("full".equals(next)&&!"full".equals(l.status()))finalizePending(l.id(),"full","full",finalReason("full"),now);
    }
    void afterPrefsChanged(ObjectNode room,long now){
        String code=room.path("code").asText("");
        Listing l=listingByCode(code,false);
        if(l==null||Set.of("blocked","expired","closed").contains(l.status()))return;
        updateListingState(l,snapshot(room),l.status(),l.closedReason(),now);
    }
    void afterDirectJoin(ObjectNode room,long uid,long now){
        String code=room.path("code").asText("");
        db.update("UPDATE room_applications SET status='approved',resolution='direct_join',updated=?,decided_at=? WHERE room_code=? AND uid=? AND status='pending'",now,now,code,uid);
    }
    void afterMemberLeft(ObjectNode room,long uid,String username,long now){
        String code=room.path("code").asText("");
        Listing l=listingByCode(code,false);
        if(l==null)return;
        db.update("UPDATE room_applications SET status='left',resolution='left',updated=? WHERE room_code=? AND uid=? AND status='approved'",now,code,uid);
        if(!PUBLIC_ACTIVE.contains(l.status()))return;
        Snapshot s=snapshot(room);
        String next=s.memberCount()>=ROOM_CAPACITY?"full":"active";
        updateListingState(l,s,next,null,now);
    }
    void afterDecision(ObjectNode room,long now){
        String code=room.path("code").asText("");
        Listing l=listingByCode(code,false);
        if(l==null||Set.of("blocked","expired","closed").contains(l.status()))return;
        updateListingState(l,snapshot(room),"decided","decided",now);
        finalizePending(l.id(),"closed","decided",finalReason("decided"),now);
    }
    void afterHostEnded(ObjectNode room,long now){
        String code=room.path("code").asText("");
        Listing l=listingByCode(code,false);
        if(l!=null){
            if(!Set.of("blocked","expired").contains(l.status()))updateListingState(l,snapshot(room),"closed","ended",now);
            finalizePending(l.id(),"closed","ended",finalReason("ended"),now);
            db.update("UPDATE room_applications SET status='closed',resolution='ended',updated=? WHERE listing_id=? AND status='approved'",now,l.id());
        }
        long eventId=recordNoticeEvent(code,l==null?null:l.id(),"room-ended",room.path("host").asLong(),null,now);
        String reason="应用内提醒：饭搭子房间 "+code+" 已由房主结束，公开招募已停止。仅应用内前台可见，不是系统锁屏推送。";
        for(var raw:room.path("members"))if(raw instanceof ObjectNode member){
            long uid=member.path("id").asLong(0);
            if(uid>0&&uid!=room.path("host").asLong())notifyRoom(uid,eventId,code,"ended",reason,now);
        }
    }
    void afterPlanChanged(ObjectNode room,long now,boolean timeChanged,boolean pointChanged){
        String code=room.path("code").asText("");
        Listing l=listingByCode(code,false);
        if(l!=null)updateListingState(l,snapshot(room),l.status(),l.closedReason(),now);
        if(!timeChanged&&!pointChanged)return;
        String what=timeChanged&&pointChanged?"约定时间和集合点":timeChanged?"约定时间":"集合点";
        long eventId=recordNoticeEvent(code,l==null?null:l.id(),"plan-changed",room.path("host").asLong(),null,now);
        String reason="应用内提醒：饭搭子房间 "+code+" 的"+what+"已更新，请查看最新约饭卡。仅应用内前台可见，不是系统锁屏推送。";
        for(var raw:room.path("members"))if(raw instanceof ObjectNode member){
            long uid=member.path("id").asLong(0);
            if(uid>0&&uid!=room.path("host").asLong())notifyRoom(uid,eventId,code,"plan",reason,now);
        }
    }
    void expireDue(long now){
        var rows=db.query("SELECT l.id,l.room_code FROM room_listings l LEFT JOIN rooms r ON r.code=l.room_code WHERE l.status IN ('active','full') AND (r.code IS NULL OR r.expires<=?)",
            (r,i)->new String[]{r.getString(1),r.getString(2)},now);
        for(String[] row:rows){
            int changed=db.update("UPDATE room_listings SET status='expired',closed_reason='expired',updated=? WHERE id=? AND status IN ('active','full')",now,row[0]);
            if(changed<=0)continue;
            finalizePending(row[0],"expired","expired",finalReason("expired"),now);
        }
    }
    void reconcile(long now){
        expireDue(now);
        var rows=db.query("SELECT l.id,l.room_code,l.status,r.payload,r.expires FROM room_listings l JOIN rooms r ON r.code=l.room_code WHERE l.status IN ('active','full')",
            (r,i)->new Object[]{r.getString(1),r.getString(2),r.getString(3),r.getString(4),r.getLong(5)});
        for(Object[] row:rows){
            long expires=(Long)row[4];
            if(expires<=now)continue;
            ObjectNode room=parse((String)row[3]);
            Snapshot current=snapshot(room);
            String desired;
            String reason=null;
            if(room.path("closed").asBoolean()){desired="closed";reason="ended";}
            else if(!room.path("decision").isNull()){desired="decided";reason="decided";}
            else desired=current.memberCount()>=ROOM_CAPACITY?"full":"active";
            String currentStatus=(String)row[2];
            Listing l=listingById((String)row[0],false);
            if(l==null)continue;
            if(!desired.equals(currentStatus)||!sameSnapshot(l,current))updateListingState(l,current,desired,reason,now);
            if("full".equals(desired)&&!"full".equals(currentStatus))finalizePending(l.id(),"full","full",finalReason("full"),now);
            if("decided".equals(desired)&&!"decided".equals(currentStatus))finalizePending(l.id(),"closed","decided",finalReason("decided"),now);
            if("closed".equals(desired)&&!"closed".equals(currentStatus))finalizePending(l.id(),"closed","ended",finalReason("ended"),now);
        }
    }

    String cleanFilter(String value){
        if(value==null)return null;
        String clean=value.strip();
        return clean.isEmpty()||"all".equals(clean)?null:clean;
    }

    String encodeCursor(Listing l){
        String raw=l.meetAt()+"|"+l.publishedAt()+"|"+l.id();
        return Base64.getUrlEncoder().withoutPadding().encodeToString(raw.getBytes(StandardCharsets.UTF_8));
    }
    Cursor decodeCursor(String raw){
        if(raw==null||raw.isBlank())return null;
        try{
            String text=new String(Base64.getUrlDecoder().decode(raw.strip()),StandardCharsets.UTF_8);
            String[] parts=text.split("\\|",-1);
            if(parts.length!=3||!parts[2].matches("[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}"))throw new IllegalArgumentException();
            long meetAt=Long.parseLong(parts[0]),publishedAt=Long.parseLong(parts[1]);
            if(meetAt<0||publishedAt<0)throw new IllegalArgumentException();
            return new Cursor(meetAt,publishedAt,parts[2]);
        }catch(Exception ex){throw new Problem(400,"分页游标无效");}
    }

    private boolean isShared(String id){
        return Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM room_feed_shares WHERE listing_id=?)",Boolean.class,id));
    }

    @GetMapping("/room-feed")
    @Transactional
    public List<Map<String,Object>> roomFeed(){
        long now=System.currentTimeMillis();
        reconcile(now);
        return db.query("SELECT "+LISTING_COLUMNS+",shared_at FROM room_listings JOIN room_feed_shares ON listing_id=id "+
                "WHERE status='active' AND meet_at>? AND member_count<? ORDER BY shared_at DESC,id DESC LIMIT 12",
            (r,i)->{
                Map<String,Object> card=publicCard(mapListing(r,i));
                card.put("sharedAt",r.getLong("shared_at"));
                return card;
            },now,ROOM_CAPACITY);
    }

    @GetMapping("/room-square")
    @Transactional
    public Map<String,Object> square(@RequestParam(name="area",required=false)String area,
                                     @RequestParam(name="tag",required=false)String tag,
                                     @RequestParam(name="period",required=false)String period,
                                     @RequestParam(name="cursor",required=false)String cursor,
                                     @RequestParam(name="limit",required=false)Integer pageSize){
        long now=System.currentTimeMillis();
        String areaFilter=cleanFilter(area),tagFilter=cleanFilter(tag),periodFilter=cleanFilter(period);
        if(areaFilter!=null&&!AREAS.contains(areaFilter))throw new Problem(400,"区域筛选无效");
        if(tagFilter!=null&&!TAGS.contains(tagFilter))throw new Problem(400,"标签筛选无效");
        if(periodFilter!=null&&!PERIODS.contains(periodFilter))throw new Problem(400,"时段筛选无效");
        int limit=pageSize==null?DEFAULT_PAGE_SIZE:pageSize;
        if(limit<1||limit>MAX_PAGE_SIZE)throw new Problem(400,"每页数量应在 1 到 "+MAX_PAGE_SIZE+" 之间");
        Cursor after=decodeCursor(cursor);
        reconcile(now);
        List<Map<String,Object>> items=new ArrayList<>();
        Listing lastReturned=null;boolean hasMore=false;Cursor scan=after;int chunk=Math.min(MAX_PAGE_SIZE+1,limit+1);
        while(true){
            StringBuilder sql=new StringBuilder("SELECT "+LISTING_COLUMNS+" FROM room_listings WHERE status='active' AND meet_at>?");
            List<Object> args=new ArrayList<>();args.add(now);
            if(scan!=null){
                sql.append(" AND (meet_at>? OR (meet_at=? AND published_at<?) OR (meet_at=? AND published_at=? AND id>?))");
                args.add(scan.meetAt());args.add(scan.meetAt());args.add(scan.publishedAt());args.add(scan.meetAt());args.add(scan.publishedAt());args.add(scan.id());
            }
            sql.append(" ORDER BY meet_at ASC,published_at DESC,id ASC LIMIT ?");args.add(chunk);
            var rows=db.query(sql.toString(),this::mapListing,args.toArray());
            for(Listing l:rows){
                scan=new Cursor(l.meetAt(),l.publishedAt(),l.id());
                if(l.memberCount()>=ROOM_CAPACITY)continue;
                if(areaFilter!=null&&!areaFilter.equals(l.area()))continue;
                List<String> tags=tagsList(l.tags());
                if(tagFilter!=null&&!tags.contains(tagFilter))continue;
                if(periodFilter!=null&&!periodFilter.equals(periodOf(l.meetAt())))continue;
                if(items.size()<limit){items.add(publicCard(l));lastReturned=l;}
                else{hasMore=true;break;}
            }
            if(hasMore||rows.size()<chunk)break;
        }
        List<Map<String,Object>> periods=new ArrayList<>();
        for(String id:PERIODS)periods.add(Map.of("id",id,"label",PERIOD_LABELS.get(id)));
        Map<String,Object> filters=new LinkedHashMap<>();
        filters.put("areas",AREAS);filters.put("tags",TAGS);filters.put("periods",periods);
        Map<String,Object> out=new LinkedHashMap<>();
        out.put("items",items);out.put("filters",filters);out.put("serverTime",now);
        out.put("limit",limit);out.put("hasMore",hasMore);out.put("nextCursor",hasMore&&lastReturned!=null?encodeCursor(lastReturned):null);
        out.put("notice","公开房卡只展示结构化约饭摘要，不包含房间码、成员名单、联系方式、偏好明细、申请或房间动态。申请需登录并经房主同意。");
        return out;
    }

    @GetMapping("/my-room-activities")
    @Transactional
    public Map<String,Object> myActivities(HttpServletRequest req){
        var user=accounts.me(req);long now=System.currentTimeMillis();
        reconcile(now);
        var applications=db.query("SELECT "+APPLICATION_COLUMNS+" FROM room_applications WHERE uid=? ORDER BY updated DESC,id DESC",this::mapApplication,user.id());
        List<Map<String,Object>> appViews=new ArrayList<>();
        int pendingCount=0,approvedCount=0;
        for(Application a:applications){
            Listing l=listingById(a.listingId(),false);
            if(l==null)continue;
            boolean active="approved".equals(a.status())&&isActiveMember(a.roomCode(),user.id(),now);
            if("pending".equals(a.status()))pendingCount++;
            if(active)approvedCount++;
            appViews.add(applicationView(a,l,active,true));
        }
        var hostedRows=db.query("SELECT "+LISTING_COLUMNS+" FROM room_listings WHERE host_uid=? ORDER BY updated DESC,created DESC",this::mapListing,user.id());
        List<Map<String,Object>> hosted=new ArrayList<>();
        for(Listing l:hostedRows){
            Map<String,Object> item=listingCardWithStatus(l);
            item.put("roomCode",l.roomCode());
            RoomRow rr=roomRow(l.roomCode(),false);
            item.put("roomOpen",rr!=null&&now<rr.expires());
            Number pending=db.queryForObject("SELECT COUNT(*) FROM room_applications WHERE listing_id=? AND status='pending'",Number.class,l.id());
            item.put("pendingCount",pending==null?0:pending.intValue());
            hosted.add(item);
        }
        Map<String,Object> counts=new LinkedHashMap<>();
        counts.put("pending",pendingCount);counts.put("approved",approvedCount);
        counts.put("history",Math.max(0,appViews.size()-pendingCount-approvedCount));counts.put("hosted",hosted.size());
        Map<String,Object> limits=Map.of("pendingApplications",MAX_PENDING_APPLICATIONS,"publishedRooms",MAX_PUBLISHED_ROOMS,"roomCapacity",ROOM_CAPACITY,"tags",MAX_TAGS);
        Map<String,Object> out=new LinkedHashMap<>();
        out.put("applications",appViews);out.put("hosted",hosted);out.put("counts",counts);out.put("limits",limits);out.put("serverTime",now);
        return out;
    }

    @PostMapping("/rooms/{raw}/listing")
    @Transactional
    public Map<String,Object> publish(HttpServletRequest req,@PathVariable String raw,@RequestBody(required=false) ObjectNode input){
        var user=accounts.me(req);long uid=user.id(),now=System.currentTimeMillis();
        String code=roomCode(raw);
        List<String> tags=normalizeTags(input==null?null:input.path("tags"));
        db.queryForObject("SELECT id FROM accounts WHERE id=? FOR UPDATE",Long.class,uid);
        expireDue(now);
        RoomRow rr=roomRow(code,true);
        if(rr==null)throw new Problem(404,"房间不存在或已过期");
        if(now>=rr.expires())throw new Problem(410,"房间已过期");
        ObjectNode room=parse(rr.payload());
        if(room.path("host").asLong()!=uid)throw new Problem(403,"只有房主可以发布公开招募");
        if(room.path("closed").asBoolean())throw new Problem(410,"房间已结束");
        if(room.has("decision")&&!room.get("decision").isNull())throw new Problem(409,"房间已拍板，不能再公开招募");
        if(room.path("members").size()>=ROOM_CAPACITY)throw new Problem(409,"房间已满员，不能再公开招募");
        Snapshot s=snapshot(room);
        boolean share=input!=null&&input.path("shareToFeed").isBoolean()&&input.path("shareToFeed").booleanValue();
        if(share&&s.meetAt()<=now)throw new Problem(409,"约饭时间已过，请先修改约定时间");
        Listing existing=listingByCode(code,true);
        if(existing!=null){
            if("blocked".equals(existing.status()))throw new Problem(403,"该房间公开内容已被管理员下架，不能重新发布");
            if(Set.of("closed","decided","expired").contains(existing.status()))throw new Problem(409,"当前房间状态不能重新发布公开招募");
        }
        var blocked=db.query("SELECT area,tags FROM room_listings WHERE host_uid=? AND status='blocked' AND id<>?",(r,i)->new String[]{r.getString(1),r.getString(2)},uid,existing==null?"":existing.id());
        Set<String> wantedTags=new HashSet<>(tags);
        for(String[] row:blocked)if(s.area().equals(row[0])&&new HashSet<>(tagsList(row[1])).equals(wantedTags))throw new Problem(403,"同一账号被管理员下架的相同区域与标签内容，不能立即换房间重新发布");
        Number active=db.queryForObject("SELECT COUNT(*) FROM room_listings WHERE host_uid=? AND status IN ('active','full') AND id<>?",Number.class,uid,existing==null?"":existing.id());
        if(active!=null&&active.longValue()>=MAX_PUBLISHED_ROOMS)throw new Problem(409,"每个账号最多同时公开招募 "+MAX_PUBLISHED_ROOMS+" 个房间");
        String tagData=tagsJson(tags);String listingId;
        if(existing==null){
            listingId=UUID.randomUUID().toString();
            db.update("INSERT INTO room_listings(id,room_code,host_uid,host_name,status,area,meet_at,meet_point,member_count,budget_min,budget_max,tags,published_at,created,updated,closed_reason) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL)",
                listingId,code,uid,s.hostName(),"active",s.area(),s.meetAt(),s.meetPoint(),s.memberCount(),s.budgetMin(),s.budgetMax(),tagData,now,now,now);
        }else{
            listingId=existing.id();
            db.update("UPDATE room_listings SET host_name=?,status='active',area=?,meet_at=?,meet_point=?,member_count=?,budget_min=?,budget_max=?,tags=?,published_at=?,updated=?,closed_reason=NULL WHERE id=?",
                s.hostName(),s.area(),s.meetAt(),s.meetPoint(),s.memberCount(),s.budgetMin(),s.budgetMax(),tagData,now,now,listingId);
        }
        if(share)db.update("INSERT INTO room_feed_shares(listing_id,shared_at) VALUES(?,?) ON DUPLICATE KEY UPDATE shared_at=?",listingId,now,now);
        db.update("UPDATE rooms SET revision=revision+1,updated=? WHERE code=?",now,code);
        Listing saved=listingById(listingId,false);
        Map<String,Object> listing=listingCardWithStatus(saved);
        listing.put("sharedToFeed",isShared(listingId));
        Map<String,Object> out=new LinkedHashMap<>();out.put("ok",true);out.put("listing",listing);
        out.put("limits",Map.of("publishedRooms",MAX_PUBLISHED_ROOMS,"tags",MAX_TAGS));
        return out;
    }

    @PostMapping("/rooms/{raw}/listing/withdraw")
    @Transactional
    public Map<String,Object> withdrawListing(HttpServletRequest req,@PathVariable String raw){
        var user=accounts.me(req);long uid=user.id(),now=System.currentTimeMillis();
        String code=roomCode(raw);expireDue(now);
        RoomRow rr=roomRow(code,true);
        if(rr==null)throw new Problem(404,"房间不存在或已过期");
        if(now>=rr.expires())throw new Problem(410,"房间已过期");
        ObjectNode room=parse(rr.payload());
        if(room.path("host").asLong()!=uid)throw new Problem(403,"只有房主可以停止公开招募");
        Listing l=listingByCode(code,true);
        if(l==null)throw new Problem(404,"该房间尚未发布公开招募");
        if("blocked".equals(l.status()))throw new Problem(403,"已被管理员下架的公开内容不能重新操作");
        if("withdrawn".equals(l.status()))return Map.of("ok",true,"listing",listingCardWithStatus(l));
        if(!PUBLIC_ACTIVE.contains(l.status()))throw new Problem(409,"当前状态无需撤回公开招募");
        updateListingState(l,snapshot(room),"withdrawn","withdrawn",now);
        db.update("DELETE FROM room_feed_shares WHERE listing_id=?",l.id());
        finalizePending(l.id(),"closed","withdrawn",finalReason("withdrawn"),now);
        db.update("UPDATE rooms SET revision=revision+1,updated=? WHERE code=?",now,code);
        Listing saved=listingById(l.id(),false);
        return Map.of("ok",true,"listing",listingCardWithStatus(saved));
    }

    @GetMapping("/rooms/{raw}/applications")
    @Transactional
    public Map<String,Object> applications(HttpServletRequest req,@PathVariable String raw){
        var user=accounts.me(req);long uid=user.id(),now=System.currentTimeMillis();
        String code=roomCode(raw);reconcile(now);
        Listing l=listingByCode(code,false);
        if(l==null){
            RoomRow rr=roomRow(code,false);
            if(rr==null)throw new Problem(404,"房间不存在或已过期");
            ObjectNode room=parse(rr.payload());
            if(room.path("host").asLong()!=uid)throw new Problem(403,"只有房主可以查看加入申请");
            Map<String,Object> empty=new LinkedHashMap<>();empty.put("listing",null);empty.put("items",List.of());empty.put("pendingCount",0);return empty;
        }
        if(l.hostUid()!=uid)throw new Problem(403,"只有房主可以查看加入申请");
        var rows=db.query("SELECT "+APPLICATION_COLUMNS+" FROM room_applications WHERE listing_id=? ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END,updated DESC,id DESC",this::mapApplication,l.id());
        List<Map<String,Object>> items=new ArrayList<>();int pending=0;
        for(Application a:rows){
            if("pending".equals(a.status()))pending++;
            boolean active="approved".equals(a.status())&&isActiveMember(a.roomCode(),a.uid(),now);
            Map<String,Object> item=applicationView(a,l,active,true);
            item.put("username",a.username());item.put("decidedAt",a.decidedAt());
            items.add(item);
        }
        Map<String,Object> out=new LinkedHashMap<>();out.put("listing",listingCardWithStatus(l));out.put("items",items);out.put("pendingCount",pending);
        return out;
    }

    @PostMapping("/rooms/{raw}/applications/{id}/{action}")
    @Transactional
    public Map<String,Object> decideApplication(HttpServletRequest req,@PathVariable String raw,@PathVariable String id,@PathVariable String action){
        var user=accounts.me(req);long uid=user.id(),now=System.currentTimeMillis();
        check(Set.of("approve","reject").contains(action),"申请操作无效");
        long appId=numericId(id,"申请编号无效");String code=roomCode(raw);expireDue(now);
        RoomRow rr=roomRow(code,true);
        if(rr==null)throw new Problem(404,"房间不存在或已过期");
        ObjectNode room=parse(rr.payload());
        if(room.path("host").asLong()!=uid)throw new Problem(403,"只有房主可以处理加入申请");
        Listing l=listingByCode(code,true);
        if(l==null)throw new Problem(404,"该房间尚未发布公开招募");
        Application a=applicationById(appId,true);
        if(a==null||!a.listingId().equals(l.id())||!a.roomCode().equals(code))throw new Problem(404,"申请不存在");
        if(roomMember(room,a.uid())!=null&&Set.of("pending","approved").contains(a.status())){
            if("pending".equals(a.status()))db.update("UPDATE room_applications SET status='approved',resolution='already_member',updated=?,decided_by=?,decided_at=? WHERE id=?",now,uid,now,appId);
            Snapshot current=snapshot(room);
            String currentStatus=current.memberCount()>=ROOM_CAPACITY?"full":"active";
            if(PUBLIC_ACTIVE.contains(l.status()))updateListingState(l,current,currentStatus,null,now);
            Map<String,Object> out=new LinkedHashMap<>();out.put("ok",true);out.put("status","approved");out.put("alreadyMember",true);
            out.put("full",current.memberCount()>=ROOM_CAPACITY);out.put("listingStatus",currentStatus);return out;
        }
        if(!"pending".equals(a.status()))throw new Problem(409,"该申请已处理或已结束："+applicationStatusText(a,l,isActiveMember(code,a.uid(),now)));
        if(now>=rr.expires())throw new Problem(410,"房间已过期，不能再处理申请");
        if(room.path("closed").asBoolean()){
            if(!Set.of("blocked","expired").contains(l.status()))updateListingState(l,snapshot(room),"closed","ended",now);
            finalizePending(l.id(),"closed","ended",finalReason("ended"),now);
            throw new Problem(410,"房间已结束，不能再处理申请");
        }
        if(room.has("decision")&&!room.get("decision").isNull()){
            if(!Set.of("blocked","expired","closed").contains(l.status()))updateListingState(l,snapshot(room),"decided","decided",now);
            finalizePending(l.id(),"closed","decided",finalReason("decided"),now);
            throw new Problem(409,"房间已拍板，不能再处理申请");
        }
        if(room.path("members").size()>=ROOM_CAPACITY){
            if(PUBLIC_ACTIVE.contains(l.status()))updateListingState(l,snapshot(room),"full",null,now);
            finalizePending(l.id(),"full","full",finalReason("full"),now);
            throw new Problem(409,"房间已满员，无法通过该申请");
        }
        if(!"active".equals(l.status()))throw new Problem(409,"公开招募已停止，不能再处理申请");
        if("reject".equals(action)){
            db.update("UPDATE room_applications SET status='rejected',resolution='rejected',updated=?,decided_by=?,decided_at=? WHERE id=?",now,uid,now,appId);
            long eventId=recordNoticeEvent(code,l.id(),"application-rejected",uid,a.uid(),now);
            notifySquare(a.uid(),eventId,l.id(),"rejected","很遗憾，房主婉拒了你的公开约饭申请。可继续浏览其他公开饭局。",now);
            return Map.of("ok",true,"status","rejected","listingStatus",l.status());
        }
        String username=db.queryForObject("SELECT username FROM accounts WHERE id=?",String.class,a.uid());
        ObjectNode pref=Rooms.normalizePrefs(json,parse(a.prefs()));
        ObjectNode member=room.withArray("members").addObject();
        Rooms.initMember(json,member,a.uid(),username,pref);
        Rooms.addEvent(room,"join",a.uid(),username,username+" 加入了房间",now);
        db.update("UPDATE room_applications SET status='approved',resolution='approved',updated=?,decided_by=?,decided_at=? WHERE id=?",now,uid,now,appId);
        db.update("UPDATE rooms SET payload=?,revision=revision+1,updated=? WHERE code=?",room.toString(),now,code);
        Snapshot s=snapshot(room);String listingStatus=s.memberCount()>=ROOM_CAPACITY?"full":"active";
        updateListingState(l,s,listingStatus,null,now);
        if("full".equals(listingStatus))finalizePending(l.id(),"full","full",finalReason("full"),now);
        long eventId=recordNoticeEvent(code,l.id(),"application-approved",uid,a.uid(),now);
        notifySquare(a.uid(),eventId,l.id(),"approved","你的公开约饭申请已通过，已正式加入房间。请在「我的约饭」查看并进入房间。",now);
        Map<String,Object> out=new LinkedHashMap<>();out.put("ok",true);out.put("status","approved");out.put("full","full".equals(listingStatus));out.put("listingStatus",listingStatus);
        return out;
    }

    @PostMapping("/room-listings/{id}/apply")
    @Transactional
    public Map<String,Object> apply(HttpServletRequest req,@PathVariable String id,@RequestBody ObjectNode input){
        var user=accounts.me(req);long uid=user.id(),now=System.currentTimeMillis();
        String listingId=listingId(id);
        ObjectNode applicantPrefs=Rooms.normalizePrefs(json,input==null?null:input.path("prefs"));
        reconcile(now);
        db.queryForObject("SELECT id FROM accounts WHERE id=? FOR UPDATE",Long.class,uid);
        Listing initial=listingById(listingId,false);
        if(initial==null)throw new Problem(404,"公开饭局不存在");
        String code=initial.roomCode();
        RoomRow rr=roomRow(code,true);
        if(rr==null)throw new Problem(404,"房间不存在或已过期");
        if(now>=rr.expires())throw new Problem(410,"房间已过期");
        ObjectNode room=parse(rr.payload());
        if(room.path("closed").asBoolean())throw new Problem(410,"房间已结束");
        if(roomMember(room,uid)!=null)throw new Problem(409,"你已是该房间成员");
        if(room.has("decision")&&!room.get("decision").isNull())throw new Problem(409,"房间已拍板，停止招募");
        Listing l=listingById(listingId,true);
        if(l==null)throw new Problem(404,"公开饭局不存在");
        if(room.path("members").size()>=ROOM_CAPACITY){
            if(PUBLIC_ACTIVE.contains(l.status()))updateListingState(l,snapshot(room),"full",null,now);
            finalizePending(l.id(),"full","full",finalReason("full"),now);
            throw new Problem(409,"该饭局已满员，暂时不能申请");
        }
        if(room.path("closed").asBoolean())throw new Problem(410,"房间已结束");
        if(room.has("decision")&&!room.get("decision").isNull())throw new Problem(409,"房间已拍板，停止招募");
        if(!"active".equals(l.status()))throw new Problem(409,"该饭局当前不在公开招募");
        var existingRows=db.query("SELECT "+APPLICATION_COLUMNS+" FROM room_applications WHERE room_code=? AND uid=? FOR UPDATE",this::mapApplication,code,uid);
        Application existing=existingRows.isEmpty()?null:existingRows.get(0);
        if(existing!=null&&!Set.of("withdrawn").contains(existing.status())){
            if("pending".equals(existing.status()))throw new Problem(409,"已提交过申请，请等待房主处理");
            if("approved".equals(existing.status()))throw new Problem(409,"你已是该房间成员");
            throw new Problem(409,"当前申请状态不能重新提交："+applicationStatusText(existing,l,false));
        }
        Number pending=db.queryForObject("SELECT COUNT(*) FROM room_applications WHERE uid=? AND status='pending'",Number.class,uid);
        if(pending!=null&&pending.longValue()>=MAX_PENDING_APPLICATIONS)throw new Problem(409,"最多同时保留 "+MAX_PENDING_APPLICATIONS+" 份待处理申请，请先撤回或等待处理");
        String prefData=applicantPrefs.toString();long applicationId;
        if(existing==null){
            KeyHolder keys=new GeneratedKeyHolder();
            db.update(connection->{
                PreparedStatement ps=connection.prepareStatement("INSERT INTO room_applications(listing_id,room_code,uid,username,prefs,status,resolution,created,updated,decided_by,decided_at) VALUES(?,?,?,?,?,'pending',NULL,?,?,NULL,NULL)",Statement.RETURN_GENERATED_KEYS);
                ps.setString(1,l.id());ps.setString(2,code);ps.setLong(3,uid);ps.setString(4,user.username());ps.setString(5,prefData);ps.setLong(6,now);ps.setLong(7,now);return ps;
            },keys);
            Number key=keys.getKey();applicationId=key==null?0:key.longValue();
        }else{
            applicationId=existing.id();
            db.update("UPDATE room_applications SET listing_id=?,username=?,prefs=?,status='pending',resolution=NULL,created=?,updated=?,decided_by=NULL,decided_at=NULL WHERE id=?",l.id(),user.username(),prefData,now,now,applicationId);
        }
        long eventId=recordNoticeEvent(code,l.id(),"application-new",uid,l.hostUid(),now);
        notifySquare(l.hostUid(),eventId,l.id(),"application","应用内提醒："+user.username()+" 申请加入你的公开饭局，请进入房间查看申请标签并处理。仅应用内前台可见。",now);
        Application saved=applicationById(applicationId,false);
        Map<String,Object> out=new LinkedHashMap<>();out.put("ok",true);out.put("application",applicationView(saved,l,false,true));
        out.put("pendingLimit",MAX_PENDING_APPLICATIONS);return out;
    }

    @PostMapping("/room-applications/{id}/withdraw")
    @Transactional
    public Map<String,Object> withdrawApplication(HttpServletRequest req,@PathVariable String id){
        var user=accounts.me(req);long uid=user.id(),now=System.currentTimeMillis();
        long appId=numericId(id,"申请编号无效");
        Application a=applicationById(appId,true);
        if(a==null)throw new Problem(404,"申请不存在");
        if(a.uid()!=uid)throw new Problem(403,"只能撤回自己的申请");
        Listing l=listingById(a.listingId(),false);
        if("withdrawn".equals(a.status())){
            Map<String,Object> out=new LinkedHashMap<>();out.put("ok",true);out.put("status","withdrawn");if(l!=null)out.put("application",applicationView(a,l,false,true));return out;
        }
        if(!"pending".equals(a.status()))throw new Problem(409,"申请已处理或结束，不能撤回");
        db.update("UPDATE room_applications SET status='withdrawn',resolution='withdrawn',updated=? WHERE id=?",now,appId);
        if(l!=null){
            long eventId=recordNoticeEvent(a.roomCode(),l.id(),"application-withdrawn",uid,l.hostUid(),now);
            notifySquare(l.hostUid(),eventId,l.id(),"withdrawn","应用内提醒："+a.username()+" 已撤回公开约饭申请。",now);
        }
        Application saved=applicationById(appId,false);
        Map<String,Object> out=new LinkedHashMap<>();out.put("ok",true);out.put("status","withdrawn");if(l!=null)out.put("application",applicationView(saved,l,false,true));return out;
    }

    @PostMapping("/rooms/{raw}/members/{uid}/remove")
    @Transactional
    public Map<String,Object> removeMember(HttpServletRequest req,@PathVariable String raw,@PathVariable("uid") String uidRaw){
        var host=accounts.me(req);long hostId=host.id(),targetId=numericId(uidRaw,"成员编号无效"),now=System.currentTimeMillis();
        String code=roomCode(raw);expireDue(now);
        RoomRow rr=roomRow(code,true);
        if(rr==null)throw new Problem(404,"房间不存在或已过期");
        if(now>=rr.expires())throw new Problem(410,"房间已过期");
        ObjectNode room=parse(rr.payload());
        if(room.path("host").asLong()!=hostId)throw new Problem(403,"只有房主可以移出成员");
        if(room.path("closed").asBoolean())throw new Problem(410,"房间已结束");
        if(room.has("decision")&&!room.get("decision").isNull())throw new Problem(409,"已拍板后不能移出成员");
        if(targetId==hostId)throw new Problem(400,"不能移出房主");
        var members=room.withArray("members");String targetName=null;
        for(int i=members.size()-1;i>=0;i--){
            if(members.get(i).path("id").asLong()==targetId){targetName=members.get(i).path("username").asText("成员");members.remove(i);}
        }
        if(targetName==null)throw new Problem(404,"该成员不在房间中");
        ArrayNode removedMembers=room.path("removedMembers").isArray()?(ArrayNode)room.get("removedMembers"):room.putArray("removedMembers");
        boolean alreadyBlocked=false;for(JsonNode item:removedMembers)if(item.isIntegralNumber()&&item.asLong()==targetId){alreadyBlocked=true;break;}
        if(!alreadyBlocked)removedMembers.add(targetId);
        Rooms.addEvent(room,"remove",hostId,host.username(),"房主移出了 "+targetName,now);
        db.update("UPDATE rooms SET payload=?,revision=revision+1,updated=? WHERE code=?",room.toString(),now,code);
        Listing l=listingByCode(code,true);
        if(l!=null)db.update("UPDATE room_applications SET status='removed',resolution='removed',updated=?,decided_by=?,decided_at=? WHERE room_code=? AND uid=? AND status='approved'",now,hostId,now,code,targetId);
        if(l!=null){
            Snapshot s=snapshot(room);String next=PUBLIC_ACTIVE.contains(l.status())?"active":l.status();
            updateListingState(l,s,next,l.closedReason(),now);
            long eventId=recordNoticeEvent(code,l.id(),"member-removed",hostId,targetId,now);
            notifySquare(targetId,eventId,l.id(),"removed","你已被房主移出饭局，无法再查看房间内容。",now);
        }else{
            long eventId=recordNoticeEvent(code,null,"member-removed",hostId,targetId,now);
            notifyRoom(targetId,eventId,code,"removed","你已被房主移出房间，无法再查看房间内容。",now);
        }
        Map<String,Object> out=new LinkedHashMap<>();out.put("ok",true);out.put("removedUserId",targetId);out.put("removedName",targetName);
        out.put("memberCount",members.size());out.put("listingStatus",l==null?null:(PUBLIC_ACTIVE.contains(l.status())?"active":l.status()));return out;
    }

    @PostMapping("/room-listings/{id}/report")
    @Transactional
    public Map<String,Object> report(HttpServletRequest req,@PathVariable String id,@RequestBody ObjectNode input){
        var user=accounts.me(req);long now=System.currentTimeMillis();String listingId=listingId(id);
        check(input!=null&&input.path("reasonCode").isTextual(),"请选择举报理由");
        String reason=input.path("reasonCode").asText().strip();
        check(REPORT_LABELS.containsKey(reason),"举报理由不在允许范围内");
        reconcile(now);
        Listing l=listingById(listingId,true);
        if(l==null)throw new Problem(404,"公开饭局不存在");
        if(!"active".equals(l.status()))throw new Problem(409,"该饭局已不在公开广场，无需举报");
        try{
            db.update("INSERT INTO room_reports(listing_id,reporter_uid,reason_code,status,created) VALUES(?,?,?,'pending',?)",listingId,user.id(),reason,now);
        }catch(DuplicateKeyException ex){throw new Problem(409,"你已举报过该房卡，请等待管理员处理");}
        Map<String,Object> out=new LinkedHashMap<>();out.put("ok",true);out.put("status","pending");
        out.put("notice","举报仅提交管理员复核，不会公开举报人；仅处理公开房卡。");return out;
    }

    Accounts.User moderator(HttpServletRequest req){
        var user=accounts.me(req);if(!user.moderator())throw new Problem(403,"需要管理员权限");return user;
    }

    @GetMapping("/room-reports")
    @Transactional
    public Map<String,Object> reports(HttpServletRequest req){
        moderator(req);long now=System.currentTimeMillis();reconcile(now);
        var rows=db.query("SELECT rr.id,rr.listing_id,rr.reporter_uid,a.username,rr.reason_code,rr.status,rr.created,rr.reviewed,rr.reviewer FROM room_reports rr JOIN accounts a ON a.id=rr.reporter_uid ORDER BY CASE rr.status WHEN 'pending' THEN 0 ELSE 1 END,rr.created DESC,rr.id DESC LIMIT 200",
            (r,i)->{
                Map<String,Object> row=new LinkedHashMap<>();
                row.put("id",r.getLong("id"));row.put("listingId",r.getString("listing_id"));row.put("reporterUid",r.getLong("reporter_uid"));
                row.put("reporterName",r.getString("username"));row.put("reasonCode",r.getString("reason_code"));row.put("reasonLabel",REPORT_LABELS.getOrDefault(r.getString("reason_code"),"违规举报"));
                row.put("status",r.getString("status"));row.put("created",r.getLong("created"));row.put("reviewed",nullableLong(r,"reviewed"));row.put("reviewer",nullableLong(r,"reviewer"));return row;
            });
        Map<String,Long> counts=new HashMap<>();
        for(Map<String,Object> row:rows)counts.merge((String)row.get("listingId"),1L,Long::sum);
        List<Map<String,Object>> items=new ArrayList<>();int pending=0;
        Map<String,Map<String,Object>> cards=new HashMap<>();
        for(Map<String,Object> row:rows){
            if("pending".equals(row.get("status")))pending++;
            String listingId=(String)row.get("listingId");
            Map<String,Object> card=cards.get(listingId);
            if(card==null){Listing l=listingById(listingId,false);card=l==null?null:listingCardWithStatus(l);cards.put(listingId,card);}
            Map<String,Object> item=new LinkedHashMap<>(row);item.put("listing",card);item.put("reportCount",counts.getOrDefault(listingId,0L));items.add(item);
        }
        List<Map<String,Object>> reasons=new ArrayList<>();for(var e:REPORT_LABELS.entrySet())reasons.add(Map.of("code",e.getKey(),"label",e.getValue()));
        Map<String,Object> out=new LinkedHashMap<>();out.put("items",items);out.put("pendingCount",pending);out.put("reasons",reasons);
        out.put("notice","管理员只处理公开房卡举报：驳回单条举报，或下架公开内容并阻止该房间重新发布。");return out;
    }

    @PostMapping("/room-reports/{id}/{action}")
    @Transactional
    public Map<String,Object> decideReport(HttpServletRequest req,@PathVariable String id,@PathVariable String action){
        var admin=moderator(req);long now=System.currentTimeMillis();long reportId=numericId(id,"举报编号无效");
        check(Set.of("dismiss","take-down").contains(action),"举报处理操作无效");
        var rows=db.query("SELECT id,listing_id,reporter_uid,reason_code,status,created FROM room_reports WHERE id=? FOR UPDATE",
            (r,i)->new Object[]{r.getLong(1),r.getString(2),r.getLong(3),r.getString(4),r.getString(5),r.getLong(6)},reportId);
        if(rows.isEmpty())throw new Problem(404,"举报不存在");
        Object[] report=rows.get(0);
        if(!"pending".equals(report[4]))throw new Problem(409,"该举报已处理");
        String listingId=(String)report[1];Listing l=listingById(listingId,true);
        if(l==null)throw new Problem(404,"举报对应的公开房卡不存在");
        if("dismiss".equals(action)){
            db.update("UPDATE room_reports SET status='dismissed',reviewed=?,reviewer=? WHERE id=?",now,admin.id(),reportId);
            return Map.of("ok",true,"status","dismissed","listingStatus",l.status());
        }
        db.update("UPDATE room_listings SET status='blocked',closed_reason='blocked',updated=? WHERE id=?",now,l.id());
        db.update("UPDATE room_reports SET status='upheld',reviewed=?,reviewer=? WHERE listing_id=? AND status='pending'",now,admin.id(),l.id());
        finalizePending(l.id(),"closed","blocked",finalReason("blocked"),now);
        long eventId=recordNoticeEvent(l.roomCode(),l.id(),"listing-blocked",admin.id(),l.hostUid(),now);
        notifySquare(l.hostUid(),eventId,l.id(),"unpublished","公开约饭房卡因举报处理被管理员下架，不能重新发布。仅应用内前台可见。",now);
        return Map.of("ok",true,"status","upheld","listingStatus","blocked");
    }
}

