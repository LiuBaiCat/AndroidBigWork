package cn.scujj;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.servlet.http.HttpServletRequest;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.util.*;
import java.util.regex.Pattern;
import javax.imageio.ImageIO;
import static java.nio.charset.StandardCharsets.UTF_8;
import static cn.scujj.Catalog.check;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/menu-imports")
class MenuImports {
    /*
     * 拍照录入菜单 F14：当前尚未接入真实 OCR 模型。
     * 前端提交 recognition=demo 时，菜品名称和价格全部来自明确标注的模拟结果，
     * 必须由投稿人逐项人工校对；这里只保存为待审核隔离记录，不写入 venues/merchants 的真实菜单。
     * 后续接入真实识别时，应新增独立识别来源与准确率评估，不能复用 demo 标识冒充真实 OCR。
     */
    static final Pattern PRICE=Pattern.compile("^(?:0|[1-9]\\d{0,2})(?:\\.\\d{1,2})?$");
    static final String DEMO_NOTICE="临时演示识别，非真实 OCR；内容由人工校对后隔离待审，审核前不公开、不写入真实菜单。";
    private final Accounts accounts;
    private final Catalog catalog;
    private final JdbcTemplate db;

    MenuImports(Accounts accounts,Catalog catalog,JdbcTemplate db){
        this.accounts=accounts;this.catalog=catalog;this.db=db;
    }

    boolean knownPlace(String place){
        if(place.isEmpty()||place.length()>48)return false;
        if(catalog.samples.containsKey(place))return true;
        return catalog.published().stream().anyMatch(v->place.equals(v.path("id").asText()));
    }

    ObjectNode validate(String raw)throws IOException{
        JsonNode input;
        try{input=catalog.json.readTree(raw);}
        catch(Exception e){throw new Problem(400,"菜单提交内容格式无效");}
        check(input!=null&&input.isObject(),"菜单提交内容格式无效");
        String place=input.path("place").asText("").strip();
        check(knownPlace(place),"请选择已收录的窗口或商家");
        String source=input.path("source").asText("").strip();
        check(Set.of("student","merchant").contains(source),"请选择投稿身份");
        String recognition=input.path("recognition").asText("").strip();
        check("demo".equals(recognition),"当前仅支持明确标注的临时演示识别");
        String caption=input.path("caption").asText("").strip();
        check(input.path("caption").isMissingNode()||input.path("caption").isTextual(),"菜单说明无效");
        check(caption.length()<=80&&!caption.matches("(?s).*[\\p{Cntrl}].*"),"菜单说明最多 80 个字");
        JsonNode items=input.path("items");
        check(items.isArray()&&items.size()>=1&&items.size()<=50,"请填写 1 到 50 道菜");
        Set<String> names=new HashSet<>();
        var cleanItems=catalog.json.createArrayNode();
        for(JsonNode item:items){
            check(item!=null&&item.isObject(),"菜单菜品格式无效");
            String name=item.path("name").asText("").strip();
            check(item.path("name").isTextual()&&!name.isEmpty()&&name.length()<=24&&!name.matches("(?s).*[\\p{Cntrl}<>].*"),"请检查每道菜的菜名");
            check(names.add(name.toLowerCase(Locale.ROOT)),"菜名不能重复："+name);
            JsonNode rawPrice=item.path("price");
            String priceText;
            if(rawPrice.isTextual())priceText=rawPrice.asText().strip();
            else if(rawPrice.isNumber())priceText=rawPrice.decimalValue().stripTrailingZeros().toPlainString();
            else priceText="";
            check(PRICE.matcher(priceText).matches(),"菜价格式应为 0.01 到 999 元，最多两位小数");
            BigDecimal price=new BigDecimal(priceText);
            check(price.compareTo(BigDecimal.ZERO)>0&&price.compareTo(BigDecimal.valueOf(999))<=0,"菜价格式应为 0.01 到 999 元，最多两位小数");
            cleanItems.addObject().put("name",name).put("price",price.stripTrailingZeros().toPlainString());
        }
        var out=catalog.json.createObjectNode();
        out.put("place",place).put("source",source).put("caption",caption).put("recognition","demo")
            .put("ocrIntegrated",false).put("notice",DEMO_NOTICE);
        out.set("items",cleanItems);
        return out;
    }

    byte[][] image(MultipartFile file)throws IOException{
        if(file==null||file.isEmpty())throw new Problem(422,"请选择有效的 JPEG 菜单照片");
        byte[] raw=file.getBytes();
        if(raw.length>3145728)throw new Problem(413,"图片超过 3 MB");
        var readers=ImageIO.getImageReadersByFormatName("JPEG");
        if(!readers.hasNext())throw new Problem(422,"菜单图片仅支持 JPEG");
        var reader=readers.next();
        try(var input=ImageIO.createImageInputStream(new ByteArrayInputStream(raw))){
            reader.setInput(input);
            long pixels=(long)reader.getWidth(0)*reader.getHeight(0);
            check(pixels>0&&pixels<=16000000,"图片尺寸过大");
            BufferedImage img=reader.read(0);
            if(img==null)throw new Problem(422,"图片无法读取");
            return new byte[][]{Community.jpeg(img,2000),Community.jpeg(img,420)};
        }catch(IOException|IllegalArgumentException e){throw new Problem(422,"图片无法读取");}
        finally{reader.dispose();}
    }

    @PostMapping(consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    Map<String,Object> submit(HttpServletRequest req,@RequestParam("image") MultipartFile image,
                              @RequestParam("payload") String rawPayload)throws IOException{
        long user=accounts.me(req).id();
        ObjectNode data=validate(rawPayload);
        byte[][] sizes=image(image);
        long now=System.currentTimeMillis();
        String id=UUID.randomUUID().toString();
        String fingerprint=Accounts.hash((user+":menu:"+data+":"+Accounts.hash(sizes[0])).getBytes(UTF_8));
        db.update("INSERT INTO posts(id,uid,category,payload,created,fingerprint,image,thumb) VALUES(?,?,'menu',?,?,?,?,?) ON DUPLICATE KEY UPDATE id=id",
            id,user,data.toString(),now,fingerprint,sizes[0],sizes[1]);
        var row=db.queryForMap("SELECT id,status FROM posts WHERE fingerprint=?",fingerprint);
        Map<String,Object> out=new LinkedHashMap<>();
        out.put("ok",true);out.put("id",row.get("id"));out.put("status",row.get("status"));
        out.put("published",false);out.put("itemCount",data.path("items").size());
        out.put("recognition","demo");out.put("ocrIntegrated",false);out.put("isolated",true);
        out.put("source",data.path("source").asText());out.put("place",data.path("place").asText());
        out.put("notice",DEMO_NOTICE);
        return out;
    }
}
