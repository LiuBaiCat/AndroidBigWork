package cn.scujj;

import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.servlet.http.HttpServletRequest;
import java.util.*;
import java.awt.image.BufferedImage;
import java.io.*;
import javax.imageio.ImageIO;
import java.net.URLDecoder;
import static java.nio.charset.StandardCharsets.UTF_8;
import static cn.scujj.Catalog.check;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api")
class Community {
    private final Accounts accounts;
    private final Catalog catalog;
    private final JdbcTemplate db;
    private final Subscriptions subscriptions;
    Community(Accounts accounts,Catalog catalog,JdbcTemplate db,Subscriptions subscriptions){
        this.accounts=accounts;this.catalog=catalog;this.db=db;this.subscriptions=subscriptions;
    }
    @GetMapping("/venues")
    Map<?,?> venues(){return Map.of("venues",catalog.published(),"map",false);}

    @PostMapping("/venues")
    Map<?,?> submit(HttpServletRequest req,@RequestBody ObjectNode input){
        long user=accounts.me(req).id();
        var data=catalog.validate(input);
        return save(user,"venue",data.put("source",input.path("source").asText()),null,null);
    }
    private Map<?,?> save(long user,String type,ObjectNode data,byte[] image,byte[] thumb){
        return save(user,type,data,image,thumb,"");
    }
    private Map<?,?> save(long user,String type,ObjectNode data,byte[] image,byte[] thumb,String extraFingerprint){
        check(Set.of("student","merchant").contains(data.path("source").asText()),"请选择投稿身份");
        long now=System.currentTimeMillis();
        String id=UUID.randomUUID().toString();
        String fingerprint=Accounts.hash((user+":"+type+":"+data+":"+(image==null?"":Accounts.hash(image))+extraFingerprint).getBytes(UTF_8));
        db.update("INSERT INTO posts(id,uid,category,payload,created,fingerprint,image,thumb) VALUES(?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE id=id",
            id,user,type,data.toString(),now,fingerprint,image,thumb);
        return db.queryForMap("SELECT id,status FROM posts WHERE fingerprint=?",fingerprint);
    }
    @GetMapping("/photos")
    List<ObjectNode> photos(HttpServletRequest req){
        Long uid=null;
        try{uid=accounts.me(req).id();}catch(Problem ignored){}
        final Long viewer=uid;
        String mine=viewer==null?"0":"(SELECT COUNT(*) FROM post_likes mine WHERE mine.post_id=p.id AND mine.uid="+viewer+")";
        return db.query("SELECT p.id,p.payload,p.created,a.username,(SELECT COUNT(*) FROM post_likes l WHERE l.post_id=p.id),(SELECT COUNT(*) FROM post_comments c WHERE c.post_id=p.id),"+mine+" FROM posts p JOIN accounts a ON a.id=p.uid WHERE p.category='photo' AND p.status='public' ORDER BY p.created DESC,p.id DESC LIMIT 300",
            (r,i)->catalog.parse(r.getString(2)).put("id",r.getString(1)).put("created",r.getLong(3)).put("author",r.getString(4)).put("likes",r.getLong(5)).put("commentsCount",r.getLong(6)).put("liked",r.getLong(7)>0));
    }

    void publicPhoto(String id){
        check(id!=null&&id.matches("[a-f0-9-]{36}"),"动态不存在");
        Integer count=db.queryForObject("SELECT COUNT(*) FROM posts WHERE id=? AND category='photo' AND status='public'",Integer.class,id);
        if(count==null||count==0)throw new Problem(404,"动态不存在或尚未公开");
    }
    @GetMapping("/photos/{id}/comments")
    List<Map<String,Object>> comments(@PathVariable String id){
        publicPhoto(id);
        return db.query("SELECT username,body,created FROM post_comments WHERE post_id=? ORDER BY created DESC,id DESC LIMIT 100",
            (r,i)->Map.of("username",r.getString(1),"text",r.getString(2),"created",r.getLong(3)),id);
    }
    @PostMapping("/photos/{id}/like")
    @Transactional
    Map<String,Object> like(HttpServletRequest req,@PathVariable String id,@RequestBody ObjectNode input){
        long uid=accounts.me(req).id();publicPhoto(id);
        check(input.path("liked").isBoolean(),"请检查点赞状态");boolean liked=input.path("liked").asBoolean();int changed;
        if(liked)changed=db.update("INSERT IGNORE INTO post_likes(post_id,uid,created) VALUES(?,?,?)",id,uid,System.currentTimeMillis());
        else changed=db.update("DELETE FROM post_likes WHERE post_id=? AND uid=?",id,uid);
        Long total=db.queryForObject("SELECT COUNT(*) FROM post_likes WHERE post_id=?",Long.class,id);
        return Map.of("liked",liked,"changed",changed>0,"likes",total==null?0:total);
    }
    @PostMapping("/photos/{id}/comments")
    @Transactional
    Map<String,Object> comment(HttpServletRequest req,@PathVariable String id,@RequestBody ObjectNode input){
        var user=accounts.me(req);publicPhoto(id);var text=input.path("text");
        check(text.isTextual()&&!text.asText().strip().isEmpty()&&text.asText().strip().length()<=500,"评论请填写 1 到 500 个字");
        long now=System.currentTimeMillis();db.update("INSERT INTO post_comments(post_id,uid,username,body,created) VALUES(?,?,?,?,?)",id,user.id(),user.username(),text.asText().strip(),now);
        return Map.of("ok",true,"username",user.username(),"text",text.asText().strip(),"created",now);
    }
    @GetMapping(value={"/photos/{id}","/photos/{id}/thumb","/moderation/preview/{id}"},produces="image/jpeg")
    byte[] image(HttpServletRequest req,@PathVariable String id,@RequestParam(defaultValue="0") int index){
        boolean review=req.getServletPath().contains("/moderation/");
        if(review)moderator(req);
        String column=req.getServletPath().endsWith("/thumb")?"thumb":"image";
        if(index!=0){
            check(index==1||index==2,"图片序号无效");
            return db.query("SELECT i."+column+" FROM post_images i JOIN posts p ON p.id=i.post_id "+
                "WHERE p.id=? AND p.category='photo' AND p.status=? AND i.position_no=?",
                (r,i)->r.getBytes(1),id,review?"pending":"public",index).stream().findFirst()
                .orElseThrow(()->new Problem(404,"图片不存在"));
        }
        if(review)return db.query("SELECT "+column+" FROM posts WHERE id=? AND category IN ('photo','menu') AND status='pending'",
            (r,i)->r.getBytes(1),id).stream().findFirst().orElseThrow(()->new Problem(404,"图片不存在"));
        return db.query("SELECT "+column+" FROM posts WHERE id=? AND category='photo' AND status='public'",
            (r,i)->r.getBytes(1),id).stream().findFirst().orElseThrow(()->new Problem(404,"图片不存在"));
    }
    static byte[] jpeg(BufferedImage src,int size)throws IOException{
        double factor=Math.min(1.0,(double)size/Math.max(src.getWidth(),src.getHeight()));
        var dst=new BufferedImage(Math.max(1,(int)(src.getWidth()*factor)),Math.max(1,(int)(src.getHeight()*factor)),BufferedImage.TYPE_INT_RGB);
        var g=dst.createGraphics();
        try{g.drawImage(src,0,0,dst.getWidth(),dst.getHeight(),null);}finally{g.dispose();}
        var result=new ByteArrayOutputStream();
        ImageIO.write(dst,"jpeg",result);
        return result.toByteArray();
    }
    @PostMapping(value="/photos",consumes="image/jpeg")
    Map<?,?> upload(HttpServletRequest req,@RequestParam String place,@RequestParam String kind,
                    @RequestParam(defaultValue="") String dish,@RequestParam String source,
                    @RequestHeader(value="X-Photo-Caption",defaultValue="") String encoded)throws IOException{
        long user=accounts.me(req).id();
        var data=photoData(place,kind,dish,source,encoded);
        var image=processPhoto(req.getInputStream());
        return save(user,"photo",data,image.full(),image.thumb());
    }
    @Transactional(rollbackFor=IOException.class)
    @PostMapping(value="/photos",consumes="multipart/form-data")
    public Map<?,?> uploadGallery(HttpServletRequest req,@RequestParam String place,@RequestParam String kind,
                    @RequestParam(defaultValue="") String dish,@RequestParam String source,
                    @RequestHeader(value="X-Photo-Caption",defaultValue="") String encoded,
                    @RequestParam("images") List<MultipartFile> files)throws IOException{
        long user=accounts.me(req).id();
        check(files.size()>=2&&files.size()<=3,"一条动态最多上传 3 张照片");
        var data=photoData(place,kind,dish,source,encoded).put("imageCount",files.size());
        var images=new ArrayList<Photo>();
        for(var file:files)try(var stream=file.getInputStream()){images.add(processPhoto(stream));}
        var first=images.get(0);
        String extra=images.stream().skip(1).map(img->Accounts.hash(img.full())).collect(java.util.stream.Collectors.joining(":"));
        var result=save(user,"photo",data,first.full(),first.thumb(),extra);
        for(int i=1;i<images.size();i++){
            var image=images.get(i);
            db.update("INSERT INTO post_images(post_id,position_no,image,thumb) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE post_id=post_id",
                result.get("id"),i,image.full(),image.thumb());
        }
        return result;
    }
    private ObjectNode photoData(String place,String kind,String dish,String source,String encoded){
        String caption;
        try{caption=URLDecoder.decode(encoded,UTF_8).strip();}catch(IllegalArgumentException e){throw new Problem(400,"说明无效");}
        check(caption.length()<=80 && Set.of("food","menu","window").contains(kind)
            && kind.equals("food")==!dish.isEmpty() && catalog.dish(place,dish),"请核对菜品和照片类型");
        return catalog.json.createObjectNode().put("place",place).put("kind",kind).put("dish",dish).put("source",source).put("caption",caption);
    }
    private record Photo(byte[] full,byte[] thumb) {}
    private Photo processPhoto(InputStream stream)throws IOException{
        byte[] raw=stream.readNBytes(3145729);
        if(raw.length>3145728)throw new Problem(413,"图片超过 3 MB");
        var reader=ImageIO.getImageReadersByFormatName("JPEG").next();
        try(var input=ImageIO.createImageInputStream(new ByteArrayInputStream(raw))){
            reader.setInput(input);
            check((long)reader.getWidth(0)*reader.getHeight(0)<=16000000,"图片尺寸过大");
            var img=reader.read(0);
            return new Photo(jpeg(img,2000),jpeg(img,420));
        }catch(IOException|IllegalArgumentException e){throw new Problem(422,"图片无法读取");}
        finally{reader.dispose();}
    }
    @GetMapping("/reviews")
    List<Map<String,Object>> reviews(HttpServletRequest req){
        return db.queryForList("SELECT dish AS id, rating, body AS text FROM reviews WHERE uid=? ORDER BY reviews.id DESC LIMIT 100",accounts.me(req).id());
    }
    @PostMapping("/reviews")
    @Transactional
    Map<?,?> review(HttpServletRequest req,@RequestBody ObjectNode input){
        long user=accounts.me(req).id();
        String dish=catalog.field(input,"id",48),text=input.path("text").asText("").strip();
        check(catalog.visibleDish(dish)&&!text.isBlank()&&text.length()<=120,"请检查菜品与食评内容");
        int rating=catalog.number(input,"rating",5);
        long now=System.currentTimeMillis();
        db.update("INSERT INTO reviews(uid,dish,rating,body) VALUES(?,?,?,?)",user,dish,rating,text);
        db.update("INSERT INTO review_events(uid,dish,rating,created) VALUES(?,?,?,?)",user,dish,rating,now);
        return Map.of("ok",true);
    }
    @GetMapping("/signals")
    List<Map<String,Object>> signals(){
        return db.queryForList("SELECT dish,kind,ROUND(AVG(value)) AS value,COUNT(*) AS reports,MAX(created) AS at,MAX(expires) AS expires FROM food_signals WHERE expires>? GROUP BY dish,kind",System.currentTimeMillis());
    }
    @PostMapping("/signals")
    public Map<?,?> signal(HttpServletRequest req,@RequestBody ObjectNode input){
        long uid=accounts.me(req).id();
        String dish=catalog.field(input,"dish",48),kind=catalog.field(input,"kind",12);
        boolean stall=kind.equals("stall-open")||kind.equals("stall-closed");
        Catalog.check(stall ? (dish.equals("cart") || catalog.published().stream().anyMatch(p->dish.equals(p.path("id").asText()))) : catalog.visibleDish(dish),"请选择有效的摊位或菜单菜品");
        Catalog.check(stall || Set.of("queue","soldout").contains(kind),"反馈类型无效");
        int value=kind.equals("queue")?catalog.number(input,"minutes",120):1;
        long now=System.currentTimeMillis(),expires=now+30*60*1000;
        db.update("INSERT INTO food_signals(dish,uid,kind,value,created,expires) VALUES(?,?,?,?,?,?) ON DUPLICATE KEY UPDATE value=VALUES(value),created=VALUES(created),expires=VALUES(expires)",dish,uid,kind,value,now,expires);
        Map<String,Object> alert=stall?subscriptions.recordSignal(dish,kind.endsWith("open")?"open":"closed","signal",true):Map.of();
        Map<String,Object> out=new LinkedHashMap<>();
        out.put("ok",true);out.put("expires",expires);out.put("temporary",stall);out.put("subscriptionAlert",alert);
        return out;
    }
    long moderator(HttpServletRequest req){
        var user=accounts.me(req);
        if(!user.moderator())throw new Problem(403,"需要审核权限");
        return user.id();
    }
    @GetMapping("/moderation")
    List<Map<String,Object>> queue(HttpServletRequest req){
        moderator(req);
        return db.queryForList("SELECT id,uid,category,payload,created FROM posts WHERE status='pending' ORDER BY created");
    }
    @Transactional
    @PostMapping("/moderation/{id}/{action}")
    public Map<?,?> decide(HttpServletRequest req,@PathVariable String id,@PathVariable String action){
        long admin=moderator(req);
        check(Set.of("approve","reject").contains(action),"操作无效");
        var row=db.queryForList("SELECT uid,category,payload,created FROM posts WHERE id=? AND status='pending' FOR UPDATE",id);
        check(row.size()==1,"投稿已处理或不存在");
        var item=row.get(0);
        boolean approve=action.equals("approve");
        String category=String.valueOf(item.get("category"));
        boolean isolatedMenu=approve&&"menu".equals(category);
        if(approve && "venue".equals(category))
            catalog.publish(id,catalog.parse(item.get("payload").toString()),(Long)item.get("created"));
        if(approve && "claim".equals(category)){
            long owner=((Number)item.get("uid")).longValue();
            check(owner!=admin,"不能审核自己的认领申请");
            catalog.bind(catalog.parse(item.get("payload").toString()).path("place").asText(),owner);
        }
        String status=approve?(isolatedMenu?"approved":"public"):"rejected";
        db.update("UPDATE posts SET reviewer=?, reviewed=?,status=?,fingerprint=NULL WHERE id=?",admin,System.currentTimeMillis(),status,id);
        return Map.of("ok",true,"status",status,"published",approve&&!isolatedMenu);
    }
}
