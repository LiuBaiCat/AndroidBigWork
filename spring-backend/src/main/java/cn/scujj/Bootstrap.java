package cn.scujj;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.*;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.core.io.ClassPathResource;

@Configuration
class Bootstrap {
 record Sample(String id,String hall,int floor,String number,String shop,double x,double y,String location,
               String kind,String name,int start,int end,int mins) {}
 @Bean CommandLineRunner initialize(JdbcTemplate db,ObjectMapper json,
                                    org.springframework.core.env.Environment env) {
  return args -> {
   var samples=List.of(
    new Sample("west","一食堂",1,"06","家常饭",.30,.42,"一楼 · 06 号窗口","食堂窗口","一食堂",630,1200,4),
    new Sample("east","二食堂",2,"08","面食档",.48,.78,"二楼 · 08 号窗口","食堂窗口","二食堂",660,1230,7),
    new Sample("cafe","",0,"","",.35,.25,"图书馆南侧","校内店铺","青柚轻食",450,1290,5),
    new Sample("stove","",0,"","",.88,.62,"东门外 · 右侧街角","校外商家","东门小馆",600,1320,10),
    new Sample("cart","",0,"","",.90,.78,"东门外 · 路口","流动摊位","晚风小摊",1020,1380,9),
    new Sample("west2","一食堂",2,"03","手工水饺",.30,.42,"二楼 · 03 号窗口","食堂窗口","一食堂",630,1200,4),
    new Sample("east1","二食堂",1,"02","蒸点铺",.48,.78,"一楼 · 02 号窗口","食堂窗口","二食堂",420,660,7));
   for(var s:samples) {
    var p=json.createObjectNode().put("id",s.id()).put("demo",true).put("name",s.name()).put("kind",s.kind()).put("location",s.location())
       .put("mins",s.mins()).put("shop",s.shop());
    p.set("localPoint",json.createArrayNode().add(s.x()).add(s.y()));
    if(s.floor()>0)p.put("hall",s.hall()).put("floor",s.floor()).put("number",s.number());
    var hours=p.putArray("hours");
    if(s.id().startsWith("west")){hours.addArray().add(630).add(840);hours.addArray().add(990).add(1200);} else if(s.id().equals("east")){hours.addArray().add(660).add(810);hours.addArray().add(1020).add(1230);} else hours.addArray().add(s.start()).add(s.end());
    db.update("INSERT INTO venues VALUES(?,?,0,?) ON DUPLICATE KEY UPDATE payload=IF(revision=0,VALUES(payload),payload)",s.id(),p.toString(),0L);
   }
   for(var seed:json.readTree(new ClassPathResource("campus-seed.json").getInputStream())) {
    var p=json.createObjectNode().put("id",seed.path("id").asText()).put("demo",false)
       .put("planOnly",true).put("catalogued",true).put("kind",seed.path("kind").asText())
       .put("name",seed.path("name").asText()).put("location",seed.path("location").asText())
       .put("map",seed.path("map").asText()).put("section",seed.path("section").asText())
       .put("code",seed.path("code").asText()).put("block",seed.path("block").asInt());
    db.update("INSERT INTO venues(id,payload,revision,created) VALUES(?,?,0,0) ON DUPLICATE KEY UPDATE payload=IF(revision=0,VALUES(payload),payload)",p.path("id").asText(),p.toString());
   }
   String username=env.getProperty("ADMIN_USERNAME"),password=env.getProperty("ADMIN_PASSWORD");
   if(username!=null&&!username.isBlank()&&password!=null&&password.length()>=12
      &&db.queryForObject("SELECT COUNT(*) FROM accounts WHERE username=?",Integer.class,username)==0)
    db.update("INSERT INTO accounts(username,password_hash,moderator) VALUES(?,?,TRUE)",username,new BCryptPasswordEncoder(12).encode(password));
  };
 }
}

