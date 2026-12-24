package cn.scujj;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.servlet.http.HttpServletRequest;
import java.security.SecureRandom;
import java.sql.PreparedStatement;
import java.sql.Statement;
import java.util.*;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import static cn.scujj.Catalog.check;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/rooms")
class Rooms {
    static final long BASE_TTL=6*60*60*1000L;
    static final long MEET_GRACE=2*60*60*1000L;
    static final long MAX_AHEAD=24*60*60*1000L;
    static final Set<String> MEET_POINTS=Set.of("一食堂门口","二食堂门口","杏坛广场","校车站","图书馆南侧","东门","后街入口");
    static final Set<String> VOTES=Set.of("想去","都行","不想去");
    static final List<String> PHRASES=List.of("我到了","在集合点等你","晚 5 分钟","改到 12:30","今天不去了");
    private static final Set<String> PHRASE_SET=Set.copyOf(PHRASES);
    private static final String ALPHABET="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final Set<Integer> BUDGETS=Set.of(8,10,12,15,20,30);
    private static final Set<Integer> MINUTES=Set.of(5,8,10,15);
    private static final Set<String> TASTES=Set.of("不限","咸香","清淡","香辣");
    private static final Set<String> AVOID=Set.of("辣椒","鸡蛋","牛肉","猪肉","鸡肉","鱼肉","虾","面食");
    private final Accounts accounts;
    private final Catalog catalog;
    private final JdbcTemplate db;
    private final ObjectMapper json;
    private final RoomSquare square;
    private final SecureRandom random=new SecureRandom();
    record Row(String payload,int revision,long created,long expires) {}

    Rooms(Accounts accounts,Catalog catalog,JdbcTemplate db,ObjectMapper json,RoomSquare square){
        this.accounts=accounts;this.catalog=catalog;this.db=db;this.json=json;this.square=square;
    }

    ObjectNode parse(String data){
        try{return (ObjectNode)json.readTree(data);}
        catch(Exception ex){throw new IllegalStateException(ex);}
    }
    static ObjectNode normalizePrefs(ObjectMapper json,JsonNode input){
        check(input!=null&&input.isObject(),"请设置个人用餐偏好");
        var budget=input.path("budget"); var mins=input.path("mins"); var taste=input.path("taste");
        var avoid=input.path("avoid"); var open=input.path("open"); var skip=input.path("skip");
        check(budget.isInt()&&BUDGETS.contains(budget.asInt()),"请检查预算");
        check(mins.isInt()&&MINUTES.contains(mins.asInt()),"请检查步行范围");
        check(taste.isTextual()&&TASTES.contains(taste.asText()),"请检查口味");
        check(avoid.isArray()&&avoid.size()<=AVOID.size(),"请检查忌口");
        var list=new ArrayList<String>();
        for(var item:avoid){check(item.isTextual()&&AVOID.contains(item.asText())&&!list.contains(item.asText()),"请检查忌口");list.add(item.asText());}
        check(open.isBoolean()&&skip.isBoolean(),"请检查筛选开关");
        var out=json.createObjectNode().put("budget",budget.asInt()).put("mins",mins.asInt()).put("taste",taste.asText());
        var array=out.putArray("avoid");for(var item:list)array.add(item);
        return out.put("open",open.asBoolean()).put("skip",skip.asBoolean());
    }
    boolean samePrefs(JsonNode a,JsonNode b){
        if(a==null||b==null||!a.isObject()||!b.isObject())return false;
        if(a.path("budget").asInt()!=b.path("budget").asInt()
            ||a.path("mins").asInt()!=b.path("mins").asInt()
            ||!Objects.equals(a.path("taste").asText(null),b.path("taste").asText(null))
            ||a.path("open").asBoolean()!=b.path("open").asBoolean()
            ||a.path("skip").asBoolean()!=b.path("skip").asBoolean())return false;
        var left=a.path("avoid");
        var right=b.path("avoid");
        if(!left.isArray()||!right.isArray()||left.size()!=right.size())return false;
        var leftValues=new HashSet<String>();
        var rightValues=new HashSet<String>();
        for(var item:left){if(!item.isTextual()||!leftValues.add(item.asText()))return false;}
        for(var item:right){if(!item.isTextual()||!rightValues.add(item.asText()))return false;}
        return leftValues.equals(rightValues);
    }
    long meetAt(JsonNode input,long now){
        var value=input==null?null:input.path("meetAt");
        check(value!=null&&value.isIntegralNumber(),"请选择约定时间");
        long at=value.asLong();
        check(at>now,"约定时间必须晚于当前时间");
        check(at<=now+MAX_AHEAD,"约定时间最多提前 24 小时");
        return at;
    }
    String meetPoint(JsonNode input){
        var value=input==null?null:input.path("meetPoint");
        check(value!=null&&value.isTextual()&&MEET_POINTS.contains(value.asText()),"请选择有效集合点");
        return value.asText();
    }
    long expires(long meetAt,long now){return Math.max(now+BASE_TTL,meetAt+MEET_GRACE);}
    ObjectNode defaultContact(){return json.createObjectNode().put("type","").put("value","").put("shared",false);}
    ObjectNode storedContact(ObjectNode member){
        var out=defaultContact();
        if(member.path("contact") instanceof ObjectNode contact){
            if(contact.path("type").isTextual())out.put("type",contact.path("type").asText());
            if(contact.path("value").isTextual())out.put("value",contact.path("value").asText());
            out.put("shared",contact.path("shared").asBoolean(false));
        }
        return out;
    }
    static void initMember(ObjectMapper json,ObjectNode item,long uid,String username,ObjectNode pref){
        item.put("id",uid).put("username",username);
        item.set("prefs",pref);
        item.set("contact",json.createObjectNode().put("type","").put("value","").put("shared",false));
        item.set("votes",json.createObjectNode());
        item.putArray("swapped");
    }
    static void addEvent(ObjectNode room,String type,long uid,String username,String text,long now){
        ArrayNode events=room.path("events").isArray()?(ArrayNode)room.path("events"):room.putArray("events");
        var event=events.addObject().put("type",type).put("by",uid).put("byName",username).put("at",now)
            .put("text",text.length()<=120?text:text.substring(0,120));
        while(events.size()>20)events.remove(0);
    }
    void notifyRoomMembers(ObjectNode room,long actor,String kind,String message,long now){
        String code=room.path("code").asText("");
        if(!code.matches("[A-HJ-NP-Z2-9]{6}"))return;
        KeyHolder keys=new GeneratedKeyHolder();
        db.update(connection->{
            PreparedStatement statement=connection.prepareStatement(
                "INSERT INTO room_notice_events(room_code,kind,actor_uid,subject_uid,created) VALUES(?,?,?,NULL,?)",Statement.RETURN_GENERATED_KEYS);
            statement.setString(1,code);statement.setString(2,kind);statement.setLong(3,actor);statement.setLong(4,now);return statement;
        },keys);
        Number generated=keys.getKey();if(generated==null)return;
        long eventId=generated.longValue();String text=message.length()<=180?message:message.substring(0,180);
        for(JsonNode raw:room.path("members")){
            long uid=raw.path("id").asLong(0);if(uid<=0||uid==actor)continue;
            db.update("INSERT IGNORE INTO notifications(uid,target_type,target_id,place,event_id,state,reason,demo,created,read_at) VALUES(?,?,?,?,?,?,?,FALSE,?,NULL)",
                uid,"room",code,"room:"+code,eventId,"room-update",text,now);
        }
    }
    String code(String raw){
        String c=raw==null?"":raw.strip().toUpperCase(Locale.ROOT);
        check(c.matches("[A-HJ-NP-Z2-9]{6}"),"房间码是 6 位字母和数字");
        return c;
    }
    Row row(String code,boolean lock){
        var rows=db.query("SELECT payload,revision,created,expires FROM rooms WHERE code=?"+(lock?" FOR UPDATE":""),
            (r,i)->new Row(r.getString(1),r.getInt(2),r.getLong(3),r.getLong(4)),code);
        return rows.isEmpty()?null:rows.get(0);
    }
    void cleanup(long now){square.expireDue(now);db.update("DELETE FROM rooms WHERE expires<=?",now);}
    @Transactional
    public int emitDueReminders(long now){
        cleanup(now);
        long lead=10*60*1000L;
        var active=db.query("SELECT payload FROM rooms WHERE expires>?",(r,i)->parse(r.getString(1)),now);
        int added=0;
        for(var room:active){
            if(room.path("closed").asBoolean()||!room.path("members").isArray()||room.path("members").isEmpty())continue;
            long meetAt=room.path("meetAt").asLong(0);
            if(meetAt<=0||now<meetAt-lead||now>=meetAt)continue;
            String code=room.path("code").asText("");
            if(!code.matches("[A-HJ-NP-Z2-9]{6}"))continue;
            long remain=Math.max(1L,(long)Math.ceil((meetAt-now)/60000.0));
            String point=room.path("meetPoint").asText("集合点");
            String place="room:"+code;
            String message="应用内提醒：饭搭子房间 "+code+" 距离约定时间约 "+remain+" 分钟，请在「"+point+"」集合。仅应用内前台可见，不是系统锁屏推送。";
            if(message.length()>180)message=message.substring(0,180);
            for(var raw:room.path("members")){
                if(!(raw instanceof ObjectNode member))continue;
                long uid=member.path("id").asLong(0);
                if(uid<=0)continue;
                added+=db.update(
                    "INSERT IGNORE INTO notifications(uid,target_type,target_id,place,event_id,state,reason,demo,created,read_at) VALUES(?,?,?,?,?,?,?,FALSE,?,NULL)",
                    uid,"room",code,place,meetAt,"upcoming",message,now);
            }
        }
        return added;
    }
    boolean contactFilled(ObjectNode contact){
        return contact!=null&&contact.path("type").isTextual()&&!contact.path("type").asText().isBlank()
            &&contact.path("value").isTextual()&&!contact.path("value").asText().isBlank();
    }
    void validateContact(String type,String value){
        if("wechat".equals(type))check(value.matches("[A-Za-z0-9_-]{6,20}"),"微信号应为 6 到 20 位字母、数字、下划线或减号");
        else if("qq".equals(type))check(value.matches("[0-9]{5,12}"),"QQ 号应为 5 到 12 位数字");
        else check(false,"联系方式仅支持微信号或 QQ 号，不支持手机号");
    }
    boolean placeExists(String id){
        if(catalog.samples.containsKey(id))return true;
        return catalog.published().stream().anyMatch(p->id.equals(p.path("id").asText()));
    }
    String placeName(String id){
        var demo=DemoCatalog.VENUES.get(id);
        if(demo!=null)return demo.name();
        return catalog.published().stream().filter(p->id.equals(p.path("id").asText())).map(p->{
            String shop=p.path("shop").asText("").strip();
            return shop.isEmpty()?p.path("name").asText(id):shop;
        }).findFirst().orElse(id);
    }
    String dishName(String place,String dish){
        for(var item:DemoCatalog.DISHES)if(item.place().equals(place)&&item.id().equals(dish))return item.name();
        for(var p:catalog.published())if(place.equals(p.path("id").asText())){
            for(var item:p.path("menu"))if(dish.equals(item.path("id").asText()))return item.path("name").asText(dish);
        }
        return dish;
    }
    void sanitizeContacts(ObjectNode room,long viewerId){
        ObjectNode me=member(room,viewerId);
        boolean viewerShared=me!=null&&me.path("contact").path("shared").asBoolean()&&contactFilled((ObjectNode)me.path("contact"));
        for(var raw:room.path("members")){
            if(!(raw instanceof ObjectNode m))continue;
            ObjectNode stored=storedContact(m);
            boolean filled=contactFilled(stored);
            boolean self=m.path("id").asLong()==viewerId;
            ObjectNode safe=json.createObjectNode();
            if(self){
                safe.put("type",filled?stored.path("type").asText():"").put("value",filled?stored.path("value").asText():"")
                    .put("shared",stored.path("shared").asBoolean()&&filled).put("filled",filled).put("exchanged",false);
            }else{
                boolean exchanged=viewerShared&&filled&&stored.path("shared").asBoolean();
                safe.put("type",exchanged?stored.path("type").asText():"").put("value",exchanged?stored.path("value").asText():"")
                    .put("shared",exchanged).put("filled",filled).put("exchanged",exchanged);
            }
            m.set("contact",safe);
        }
    }
    void clearContacts(ObjectNode room){
        for(var raw:room.path("members"))if(raw instanceof ObjectNode m)m.set("contact",defaultContact());
    }
    ObjectNode view(ObjectNode room,Row row,long now,long viewerId){
        var out=room.deepCopy();
        out.remove("removedMembers");
        out.put("revision",row.revision).put("created",row.created).put("expires",row.expires).put("now",now);
        ObjectNode listing=square.roomListingInfo(room.path("code").asText(""));
        if(listing==null)out.putNull("listing");else out.set("listing",listing);
        sanitizeContacts(out,viewerId);
        return out;
    }
    ObjectNode member(ObjectNode room,long uid){
        for(var item:room.path("members"))if(item.path("id").asLong()==uid)return (ObjectNode)item;
        return null;
    }
    boolean removedMember(ObjectNode room,long uid){
        for(var item:room.path("removedMembers"))if(item.isIntegralNumber()&&item.asLong()==uid)return true;
        return false;
    }
    ObjectNode load(Row row,boolean allowClosed,long now){
        if(row==null||now>=row.expires)throw new Problem(404,"房间不存在或已过期");
        var room=parse(row.payload);
        if(!allowClosed&&room.path("closed").asBoolean())throw new Problem(410,"房间已结束");
        return room;
    }
    void save(String code,ObjectNode room,long now){
        save(code,room,now,null);
    }
    void save(String code,ObjectNode room,long now,Long expires){
        if(expires==null)db.update("UPDATE rooms SET payload=?,revision=revision+1,updated=? WHERE code=?",room.toString(),now,code);
        else db.update("UPDATE rooms SET payload=?,revision=revision+1,updated=?,expires=? WHERE code=?",room.toString(),now,expires,code);
    }
    String newCode(long now){
        for(int attempt=0;attempt<20;attempt++){
            var code=new StringBuilder(6);
            for(int i=0;i<6;i++)code.append(ALPHABET.charAt(random.nextInt(ALPHABET.length())));
            if(row(code.toString(),false)==null&&!square.roomCodeExists(code.toString()))return code.toString();
        }
        throw new Problem(503,"房间创建繁忙，请重试");
    }

    @PostMapping
    @Transactional
    public ObjectNode create(HttpServletRequest req,@RequestBody ObjectNode input){
        var user=accounts.me(req); long now=System.currentTimeMillis();cleanup(now);
        long at=meetAt(input,now);String point=meetPoint(input);
        var room=json.createObjectNode().put("code","").put("host",user.id()).put("closed",false)
            .put("meetAt",at).put("meetPoint",point);
        room.putNull("decision");
        room.putArray("events");
        var members=room.putArray("members");
        var item=members.addObject();
        initMember(json,item,user.id(),user.username(),normalizePrefs(json,input.path("prefs")));
        item.put("prefsReady",input.path("prefsReady").asBoolean(true));
        String code=newCode(now);room.put("code",code);
        long expires=expires(at,now);
        db.update("INSERT INTO rooms(code,payload,revision,created,updated,expires) VALUES(?,?,1,?,?,?)",code,room.toString(),now,now,expires);
        return view(room,new Row(room.toString(),1,now,expires),now,user.id());
    }

    @GetMapping("/{raw}/preview")
    @Transactional(noRollbackFor=Problem.class)
    Map<String,Object> preview(@PathVariable String raw){
        long now=System.currentTimeMillis();cleanup(now);
        String code=code(raw);var row=row(code,false);var room=load(row,true,now);
        int count=room.path("members").size();long host=room.path("host").asLong();
        String hostName="房主";
        for(var item:room.path("members"))if(item.path("id").asLong()==host){hostName=item.path("username").asText(hostName);break;}
        Map<String,Object> out=new LinkedHashMap<>();
        out.put("meetAt",room.path("meetAt").asLong());out.put("meetPoint",room.path("meetPoint").asText(""));
        out.put("memberCount",count);out.put("hostName",hostName);
        out.put("full",count>=5);out.put("closed",room.path("closed").asBoolean());
        return out;
    }

    @GetMapping("/{raw}")
    @Transactional(noRollbackFor=Problem.class)
    ObjectNode get(HttpServletRequest req,@PathVariable String raw){
        var user=accounts.me(req);long now=System.currentTimeMillis();cleanup(now);
        String code=code(raw);var row=row(code,false);var room=load(row,true,now);
        if(member(room,user.id())==null)throw new Problem(403,"你不在这个房间中");
        return view(room,row,now,user.id());
    }

    @GetMapping("/{raw}/recommendations")
    @Transactional(noRollbackFor=Problem.class)
    Map<String,Object> recommendations(HttpServletRequest req,@PathVariable String raw){
        var viewer=accounts.me(req);long now=System.currentTimeMillis();cleanup(now);
        String code=code(raw);var row=row(code,true);var room=load(row,false,now);
        if(member(room,viewer.id())==null)throw new Problem(403,"只有房间成员可以查看共同推荐");
        JsonNode members=room.path("members");
        List<Map<String,Object>> items=new ArrayList<>();
        List<JsonNode> ready=new ArrayList<>();
        for(var member:members)if(member.path("prefsReady").asBoolean(true))ready.add(member);
        if(!ready.isEmpty()){
            long meetAt=room.path("meetAt").asLong(now);
            for(var place:catalog.published()){
                String placeId=place.path("id").asText("");
                int maxMins=place.path("mins").asInt(999),score=0;boolean all=true;
                if(placeId.isBlank())continue;
                List<Map<String,Object>> picks=new ArrayList<>();
                var menu=roomMenu(placeId,place);
                for(var memberNode:ready){
                    JsonNode prefs=memberNode.path("prefs");
                    if(!prefs.isObject()||maxMins>prefs.path("mins").asInt(0)||prefs.path("budget").asInt(0)<1||prefs.path("open").asBoolean(false)&&!openAt(place,meetAt)){all=false;break;}
                    ObjectNode chosen=null;
                    for(var meal:menu){
                        if(!roomMealAllowed(meal,prefs))continue;
                        chosen=meal;break;
                    }
                    if(chosen==null){all=false;break;}
                    int memberRank=roomMealRank(menu,chosen,prefs);
                    score+=memberRank;
                    Map<String,Object> dish=new LinkedHashMap<>();
                    dish.put("id",chosen.path("id").asText());dish.put("name",chosen.path("name").asText(chosen.path("id").asText()));
                    dish.put("taste",chosen.path("taste").asText("未标注"));dish.put("price",chosen.path("price").asDouble(0));
                    picks.add(Map.of("member",Map.of("id",memberNode.path("id").asLong(),"username",memberNode.path("username").asText("成员")),"dish",dish,"rank",memberRank));
                }
                if(all){
                    Map<String,Object> safePlace=new LinkedHashMap<>();safePlace.put("id",placeId);safePlace.put("name",place.path("name").asText(placeId));safePlace.put("location",place.path("location").asText(""));safePlace.put("mins",maxMins);
                    items.add(Map.of("place",safePlace,"picks",picks,"score",score,"open",openAt(place,meetAt),"maxMins",maxMins,"at",meetAt,"statusText",openAt(place,meetAt)?"按约定时间营业":"营业时间待核实"));
                }
            }
        }
        items.sort(Comparator.<Map<String,Object>>comparingInt(item->((Number)item.get("score")).intValue()).thenComparing(item->Boolean.TRUE.equals(item.get("open"))?0:1).thenComparingInt(item->((Number)item.get("maxMins")).intValue()));
        if(items.size()>3)items=new ArrayList<>(items.subList(0,3));
        return Map.of("items",items,"revision",row.revision,"at",now,"readyCount",ready.size(),"memberCount",members.size());
    }

    List<ObjectNode> roomMenu(String placeId,ObjectNode place){
        List<ObjectNode> out=new ArrayList<>();
        for(var sample:DemoCatalog.DISHES)if(placeId.equals(sample.place())){
            var meal=json.createObjectNode().put("id",sample.id()).put("name",sample.name()).put("price",sample.price()).put("taste",sample.taste());
            var tags=meal.putArray("tags");for(String tag:sample.tags())tags.add(tag);out.add(meal);
        }
        for(var raw:place.path("menu"))if(raw instanceof ObjectNode meal&&meal.path("active").asBoolean(true))out.add(meal.deepCopy());
        if(out.isEmpty()&&place.hasNonNull("dish"))out.add(json.createObjectNode().put("id","menu-"+placeId).put("name",place.path("dish").asText()).put("price",place.path("price").asDouble()).put("taste","未标注"));
        return out;
    }
    boolean roomMealAllowed(ObjectNode meal,JsonNode prefs){
        if(meal.path("price").asDouble(Double.MAX_VALUE)>prefs.path("budget").asDouble(0))return false;
        String wanted=prefs.path("taste").asText("不限");
        if(!"不限".equals(wanted)&&!wanted.equals(meal.path("taste").asText("")))return false;
        JsonNode avoid=prefs.path("avoid"),tags=meal.path("tags");
        if(avoid.isArray()&&!avoid.isEmpty()&&!tags.isArray())return false;
        if(avoid.isArray()&&tags.isArray())for(JsonNode value:avoid)for(JsonNode tag:tags)if(tag.asText().equals(value.asText()))return false;
        return true;
    }
    int roomMealRank(List<ObjectNode> menu,ObjectNode chosen,JsonNode prefs){
        String taste=prefs.path("taste").asText("不限");int rank=0;
        for(var meal:menu){if(!roomMealAllowed(meal,prefs))continue;if(meal==chosen||meal.path("id").equals(chosen.path("id")))return rank;rank++;}
        return rank;
    }
    boolean openAt(ObjectNode place,long at){
        JsonNode hours=place.path("hours");if(!hours.isArray()||hours.isEmpty())return false;
        var time=java.time.Instant.ofEpochMilli(at).atZone(java.time.ZoneId.systemDefault()).toLocalTime();
        int minute=time.getHour()*60+time.getMinute();
        for(JsonNode range:hours)if(range.isArray()&&range.size()==2&&minute>=range.get(0).asInt()&&minute<range.get(1).asInt())return true;
        return false;
    }

    @PostMapping("/{raw}/join")
    @Transactional
    public ObjectNode join(HttpServletRequest req,@PathVariable String raw,@RequestBody ObjectNode input){
        var user=accounts.me(req);long now=System.currentTimeMillis();cleanup(now);
        String code=code(raw);var row=row(code,true);var room=load(row,false,now);
        var existing=member(room,user.id());
        boolean added=false;
        if(existing!=null){
            if(input.path("prefsReady").asBoolean(true))existing.put("prefsReady",true).set("prefs",normalizePrefs(json,input.path("prefs")));
        }
        else{
            if(removedMember(room,user.id()))throw new Problem(403,"你已被房主移出该房间，不能通过房间码重新加入");
            if(room.path("members").size()>=5)throw new Problem(409,"房间已满，最多 5 人");
            var item=room.withArray("members").addObject();
            initMember(json,item,user.id(),user.username(),normalizePrefs(json,input.path("prefs")));
            item.put("prefsReady",input.path("prefsReady").asBoolean(true));
            addEvent(room,"join",user.id(),user.username(),user.username()+" 加入了房间",now);
            notifyRoomMembers(room,user.id(),"join",user.username()+" 加入了饭搭子房间，系统已按成员偏好更新推荐。",now);
            added=true;
        }
        save(code,room,now);
        if(added)square.afterDirectJoin(room,user.id(),now);
        square.afterMemberJoined(room,now);
        var next=new Row(room.toString(),row.revision+1,row.created,row.expires);
        return view(room,next,now,user.id());
    }

    @PostMapping("/{raw}/prefs")
    @Transactional
    public ObjectNode prefs(HttpServletRequest req,@PathVariable String raw,@RequestBody ObjectNode input){
        var user=accounts.me(req);long now=System.currentTimeMillis();cleanup(now);
        String code=code(raw);var row=row(code,true);var room=load(row,false,now);
        var existing=member(room,user.id());if(existing==null)throw new Problem(403,"你不在这个房间中");
        var nextPrefs=normalizePrefs(json,input.path("prefs"));
        if(!existing.path("prefsReady").asBoolean(true)||!samePrefs(existing.path("prefs"),nextPrefs)){
            existing.put("prefsReady",true);
            existing.set("prefs",nextPrefs);
            addEvent(room,"prefs",user.id(),user.username(),user.username()+" 更新了偏好",now);
            notifyRoomMembers(room,user.id(),"prefs",user.username()+" 更新了饭搭子偏好，系统推荐已重新整理。",now);
        }
        save(code,room,now);
        square.afterPrefsChanged(room,now);
        return view(room,new Row(room.toString(),row.revision+1,row.created,row.expires),now,user.id());
    }

    @PostMapping("/{raw}/plan")
    @Transactional
    public ObjectNode plan(HttpServletRequest req,@PathVariable String raw,@RequestBody ObjectNode input){
        var user=accounts.me(req);long now=System.currentTimeMillis();cleanup(now);
        String code=code(raw);var row=row(code,true);var room=load(row,false,now);
        if(member(room,user.id())==null)throw new Problem(403,"你不在这个房间中");
        if(room.path("host").asLong()!=user.id())throw new Problem(403,"只有房主可以修改约定时间和集合点");
        boolean hasAt=input.has("meetAt"),hasPoint=input.has("meetPoint");
        check(hasAt||hasPoint,"请修改约定时间或集合点");
        long previousMeetAt=room.path("meetAt").asLong();
        String previousMeetPoint=room.path("meetPoint").asText("");
        if(hasAt)room.put("meetAt",meetAt(input,now));
        if(hasPoint)room.put("meetPoint",meetPoint(input));
        boolean timeChanged=room.path("meetAt").asLong()!=previousMeetAt;
        boolean pointChanged=!room.path("meetPoint").asText("").equals(previousMeetPoint);
        Long nextExpires=hasAt?expires(room.path("meetAt").asLong(),now):null;
        String what=hasAt&&hasPoint?"约定时间和集合点":hasAt?"约定时间":"集合点";
        if(timeChanged||pointChanged)addEvent(room,"plan",user.id(),user.username(),"房主更新了"+what,now);
        save(code,room,now,nextExpires);
        square.afterPlanChanged(room,now,timeChanged,pointChanged);
        long end=nextExpires==null?row.expires:nextExpires;
        return view(room,new Row(room.toString(),row.revision+1,row.created,end),now,user.id());
    }

    @PostMapping("/{raw}/contact")
    @Transactional
    public ObjectNode contact(HttpServletRequest req,@PathVariable String raw,@RequestBody ObjectNode input){
        var user=accounts.me(req);long now=System.currentTimeMillis();cleanup(now);
        String code=code(raw);var row=row(code,true);var room=load(row,false,now);
        var existing=member(room,user.id());if(existing==null)throw new Problem(403,"你不在这个房间中");
        if(input.has("clear"))check(input.path("clear").isBoolean(),"请检查清除操作");
        boolean clear=input.path("clear").isBoolean()&&input.path("clear").asBoolean()
            ||(input.has("contact")&&input.path("contact").isNull());
        if(clear){
            existing.set("contact",defaultContact());
        }else{
            JsonNode source=input.has("contact")?input.path("contact"):input;
            check(source.isObject(),"请检查联系方式");
            boolean hasType=source.has("type"),hasValue=source.has("value");
            boolean hasShared=source.has("shared")||input.has("shared");
            check(hasShared||hasType||hasValue,"请提交联系方式或交换意愿");
            var stored=storedContact(existing);
            if(hasShared){
                var shared=source.has("shared")?source.path("shared"):input.path("shared");
                check(shared.isBoolean(),"请检查交换意愿");
                stored.put("shared",shared.asBoolean());
            }
            if(hasType||hasValue){
                check(hasType&&hasValue,"请同时填写联系方式类型和号码");
                JsonNode typeNode=source.path("type"),valueNode=source.path("value");
                check(typeNode.isTextual()&&valueNode.isTextual(),"请检查联系方式");
                String type=typeNode.asText().strip().toLowerCase(Locale.ROOT),value=valueNode.asText().strip();
                validateContact(type,value);
                stored.put("type",type).put("value",value);
            }
            if(!contactFilled(stored)){check(!stored.path("shared").asBoolean(),"请先填写微信号或 QQ 号，再开启交换");stored.put("shared",false);}
            check(!stored.path("shared").asBoolean()||contactFilled(stored),"请先填写微信号或 QQ 号，再开启交换");
            existing.set("contact",stored);
        }
        save(code,room,now);
        return view(room,new Row(room.toString(),row.revision+1,row.created,row.expires),now,user.id());
    }

    @PostMapping("/{raw}/vote")
    @Transactional
    public ObjectNode vote(HttpServletRequest req,@PathVariable String raw,@RequestBody ObjectNode input){
        var user=accounts.me(req);long now=System.currentTimeMillis();cleanup(now);
        String code=code(raw);var row=row(code,true);var room=load(row,false,now);
        var existing=member(room,user.id());if(existing==null)throw new Problem(403,"你不在这个房间中");
        var place=input.path("place");var value=input.path("vote");
        check(place.isTextual()&&place.asText().strip().matches("[A-Za-z0-9_-]{1,64}")&&placeExists(place.asText().strip()),"请选择有效候选地点");
        check(value.isTextual()&&VOTES.contains(value.asText().strip()),"投票只能是 想去、都行 或 不想去");
        var votes=existing.path("votes").isObject()?(ObjectNode)existing.path("votes"):existing.putObject("votes");
        votes.put(place.asText().strip(),value.asText().strip());
        save(code,room,now);
        return view(room,new Row(room.toString(),row.revision+1,row.created,row.expires),now,user.id());
    }

    @PostMapping("/{raw}/swap")
    @Transactional
    public ObjectNode swap(HttpServletRequest req,@PathVariable String raw,@RequestBody ObjectNode input){
        var user=accounts.me(req);long now=System.currentTimeMillis();cleanup(now);
        String code=code(raw);var row=row(code,true);var room=load(row,false,now);
        var existing=member(room,user.id());if(existing==null)throw new Problem(403,"你不在这个房间中");
        var dishNode=input.path("dish");
        check(dishNode.isTextual()&&dishNode.asText().strip().matches("[A-Za-z0-9_-]{1,64}"),"请选择要换掉的菜品");
        String dish=dishNode.asText().strip();
        if(input.has("place")){
            var placeNode=input.path("place");
            check(placeNode.isTextual()&&placeExists(placeNode.asText().strip()),"请选择有效候选地点");
            check(catalog.dish(placeNode.asText().strip(),dish),"换菜必须在同一地点内选择");
        }else check(catalog.visibleDish(dish),"菜品不存在或暂未开放");
        ArrayNode swapped=existing.path("swapped").isArray()?(ArrayNode)existing.path("swapped"):existing.putArray("swapped");
        boolean seen=false;for(var item:swapped)if(item.isTextual()&&dish.equals(item.asText())){seen=true;break;}
        if(!seen){
            if(swapped.size()>=3)throw new Problem(409,"最多记录 3 道换掉的菜");
            swapped.add(dish);
        }
        save(code,room,now);
        return view(room,new Row(room.toString(),row.revision+1,row.created,row.expires),now,user.id());
    }

    @PostMapping("/{raw}/say")
    @Transactional
    public ObjectNode say(HttpServletRequest req,@PathVariable String raw,@RequestBody ObjectNode input){
        var user=accounts.me(req);long now=System.currentTimeMillis();cleanup(now);
        String code=code(raw);var row=row(code,true);var room=load(row,false,now);
        var existing=member(room,user.id());if(existing==null)throw new Problem(403,"你不在这个房间中");
        var phraseNode=input.path("phrase");
        check(phraseNode.isTextual(),"请选择预设短语");
        String phrase=phraseNode.asText().strip();
        check(PHRASE_SET.contains(phrase),"只能发送预设短语");
        addEvent(room,"say",user.id(),user.username(),phrase,now);
        if(Set.of("晚 5 分钟","今天不去了").contains(phrase))notifyRoomMembers(room,user.id(),"say",user.username()+" 的饭搭子动态："+phrase,now);
        save(code,room,now);
        return view(room,new Row(room.toString(),row.revision+1,row.created,row.expires),now,user.id());
    }

    @PostMapping("/{raw}/decide")
    @Transactional
    public ObjectNode decide(HttpServletRequest req,@PathVariable String raw,@RequestBody ObjectNode input){
        var user=accounts.me(req);long now=System.currentTimeMillis();cleanup(now);
        String code=code(raw);var row=row(code,true);var room=load(row,false,now);
        if(member(room,user.id())==null)throw new Problem(403,"你不在这个房间中");
        if(room.path("host").asLong()!=user.id())throw new Problem(403,"只有房主可以拍板");
        var placeNode=input.path("place");
        check(placeNode.isTextual()&&placeNode.asText().strip().matches("[A-Za-z0-9_-]{1,64}")&&placeExists(placeNode.asText().strip()),"请选择有效候选地点");
        String place=placeNode.asText().strip();
        var pickList=input.path("picks");
        check(pickList.isArray(),"请为每位成员确认菜品");
        Map<Long,String> chosen=new HashMap<>();
        for(var item:pickList){
            check(item.isObject()&&item.path("userId").isIntegralNumber(),"请为每位成员确认菜品");
            long uid=item.path("userId").asLong();
            check(member(room,uid)!=null,"拍板成员不在房间中");
            check(!chosen.containsKey(uid),"每位成员只能确认一道菜");
            var dishNode=item.path("dish");
            check(dishNode.isTextual()&&dishNode.asText().strip().matches("[A-Za-z0-9_-]{1,64}"),"请为每位成员确认菜品");
            String dish=dishNode.asText().strip();
            check(catalog.dish(place,dish),"每人的菜必须属于拍板地点");
            chosen.put(uid,dish);
        }
        var members=room.path("members");
        check(chosen.size()==members.size(),"请为每位成员确认菜品");
        var decision=json.createObjectNode().put("place",place).put("placeName",placeName(place))
            .put("decidedBy",user.id()).put("decidedByName",user.username()).put("decidedAt",now);
        var picks=decision.putArray("picks");
        for(var rawMember:members)if(rawMember instanceof ObjectNode m){
            long uid=m.path("id").asLong();String dish=chosen.get(uid);
            check(dish!=null,"请为每位成员确认菜品");
            picks.addObject().put("userId",uid).put("username",m.path("username").asText()).put("dish",dish).put("dishName",dishName(place,dish));
        }
        room.set("decision",decision);
        addEvent(room,"decide",user.id(),user.username(),"房主拍板去「"+placeName(place)+"」",now);
        save(code,room,now);
        square.afterDecision(room,now);
        return view(room,new Row(room.toString(),row.revision+1,row.created,row.expires),now,user.id());
    }

    @PostMapping("/{raw}/leave")
    @Transactional
    public ObjectNode leave(HttpServletRequest req,@PathVariable String raw){
        var user=accounts.me(req);long now=System.currentTimeMillis();cleanup(now);
        String code=code(raw);var row=row(code,true);var room=load(row,true,now);
        var next=new Row(room.toString(),row.revision+1,row.created,row.expires);
        if(room.path("host").asLong()==user.id()){
            room.put("closed",true);clearContacts(room);save(code,room,now);
            square.afterHostEnded(room,now);
            return view(room,next,now,user.id());
        }
        if(room.path("closed").asBoolean())throw new Problem(410,"房间已结束");
        var members=room.withArray("members");boolean removed=false;
        for(int i=members.size()-1;i>=0;i--)if(members.get(i).path("id").asLong()==user.id()){members.remove(i);removed=true;}
        if(!removed)throw new Problem(403,"你不在这个房间中");
        addEvent(room,"leave",user.id(),user.username(),user.username()+" 退出了房间",now);
        save(code,room,now);
        square.afterMemberLeft(room,user.id(),user.username(),now);
        return view(room,next,now,user.id()).put("left",true);
    }
}
