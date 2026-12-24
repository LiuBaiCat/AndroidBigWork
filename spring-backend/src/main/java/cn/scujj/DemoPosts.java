package cn.scujj;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.List;
import javax.imageio.ImageIO;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** 仅本地演示启动脚本开启。固定帖子 ID，重启时保留已有互动和发布时间。 */
@Component
@ConditionalOnProperty(name="meal.demo.posts",havingValue="true")
class DemoPosts implements ApplicationRunner {
    record Sample(String id,String author,int minutes,String place,String dish,List<String> images,
                  String caption,List<String> comments) {}
    private final JdbcTemplate db;
    private final ObjectMapper json;
    DemoPosts(JdbcTemplate db,ObjectMapper json){this.db=db;this.json=json;}

    @Override
    @Transactional(rollbackFor=Exception.class)
    public void run(ApplicationArguments args)throws IOException{
        Sample[] rows=json.readValue(new ClassPathResource("feed/posts.json").getContentAsByteArray(),Sample[].class);
        long now=System.currentTimeMillis();
        long[] users=new long[rows.length];
        for(int i=0;i<rows.length;i++){
            // 中点不在登录、注册允许的字符范围内，演示身份无法被普通账号占用。
            String name=rows[i].author()+"·演示";
            db.update("INSERT INTO accounts(username,password_hash) VALUES(?, '!') ON DUPLICATE KEY UPDATE id=id",name);
            users[i]=db.queryForObject("SELECT id FROM accounts WHERE username=?",Long.class,name);
        }
        for(int i=0;i<rows.length;i++){
            Sample s=rows[i];
            if(Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM posts WHERE id=?)",Boolean.class,s.id())))continue;
            long created=now-s.minutes()*60000L;
            var data=json.createObjectNode().put("demo",true).put("kind","food").put("source","student")
                .put("place",s.place()).put("dish",s.dish()).put("caption",s.caption()).put("imageCount",s.images().size());
            for(int pos=0;pos<s.images().size();pos++){
                byte[] original=new ClassPathResource("feed/"+s.images().get(pos)+".jpg").getContentAsByteArray();
                byte[] thumb=Community.jpeg(ImageIO.read(new ByteArrayInputStream(original)),420);
                if(pos==0)db.update("INSERT INTO posts(id,uid,category,payload,created,status,image,thumb) VALUES(?,?,'photo',?,?,'public',?,?)",
                    s.id(),users[i],data.toString(),created,original,thumb);
                else db.update("INSERT INTO post_images(post_id,position_no,image,thumb) VALUES(?,?,?,?)",s.id(),pos,original,thumb);
            }
            for(int j=0;j<s.comments().size();j++){
                int author=(i+j+1)%rows.length;
                long at=created+(j+1)*45000L;
                db.update("INSERT INTO post_comments(post_id,uid,username,body,created) VALUES(?,?,?,?,?)",
                    s.id(),users[author],rows[author].author(),s.comments().get(j),at);
                db.update("INSERT INTO post_likes(post_id,uid,created) VALUES(?,?,?)",s.id(),users[author],at);
            }
        }
    }
}
