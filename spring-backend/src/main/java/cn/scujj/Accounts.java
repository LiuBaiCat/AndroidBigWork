package cn.scujj;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.security.*;
import java.util.*;
import static java.nio.charset.StandardCharsets.UTF_8;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.web.bind.annotation.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.http.ResponseEntity;

@RestController
@RequestMapping("/api/auth")
class Accounts {
    final JdbcTemplate db;
    private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder(12);
    private final SecureRandom random = new SecureRandom();
    Accounts(JdbcTemplate db) { this.db = db; }

    record Credentials(@NotNull @Pattern(regexp="[a-zA-Z0-9_一-龥]{3,24}") String username,
                       @NotBlank @Size(min=8,max=72) String password) {}
    record User(long id, String username, boolean moderator) {}

    static String hash(byte[] bytes) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes)); }
        catch(NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }
    private String digest(HttpServletRequest request) {
        String header=request.getHeader("Authorization");
        if(header==null || !header.matches("Bearer [0-9a-f]{64}")) throw new Problem(401,"请先登录");
        return hash(header.substring(7).getBytes(UTF_8));
    }
    @GetMapping("/me")
    User me(HttpServletRequest request) {
        return db.query("SELECT a.* FROM accounts a JOIN logins l ON l.uid=a.id WHERE digest=? AND expires>?",
            (r,i)->new User(r.getLong("id"),r.getString("username"),r.getBoolean("moderator")),
            digest(request),System.currentTimeMillis()).stream().findFirst()
            .orElseThrow(()->new Problem(401,"登录已过期，请重新登录"));
    }
    @PostMapping({"/register","/login"})
    @Transactional
    public Map<String,Object> sign(@Valid @RequestBody Credentials c,HttpServletRequest request) {
        if(c.password.getBytes(UTF_8).length>72) throw new Problem(400,"密码太长，请缩短至 72 字节内");
        boolean register=request.getServletPath().endsWith("/register");
        if(register) {
            try { db.update("INSERT INTO accounts(username,password_hash) VALUES(?,?)",c.username,encoder.encode(c.password)); }
            catch(DuplicateKeyException e) { throw new Problem(409,"用户名已被使用"); }
        }
        var rows=db.queryForList("SELECT * FROM accounts WHERE username=?",c.username);
        if(rows.isEmpty() || (!register && !encoder.matches(c.password,(String)rows.get(0).get("password_hash"))))
            throw new Problem(401,"用户名或密码不正确");
        var row=rows.get(0);
        byte[] bytes=new byte[32];
        random.nextBytes(bytes);
        String token=HexFormat.of().formatHex(bytes);
        long now=System.currentTimeMillis();
        db.update("DELETE FROM logins WHERE expires<=?",now);
        db.update("INSERT INTO logins VALUES(?,?,?)",hash(token.getBytes(UTF_8)),row.get("id"),now+86400000L);
        return Map.of("token",token,"username",row.get("username"),"id",row.get("id"),"moderator",row.get("moderator"));
    }
    @PostMapping("/logout")
    Map<String,Boolean> logout(HttpServletRequest request) {
        db.update("DELETE FROM logins WHERE digest=?",digest(request));
        return Map.of("ok",true);
    }
}

class Problem extends RuntimeException {
    final int status;
    Problem(int status,String message){super(message);this.status=status;}
}
@RestControllerAdvice
class Errors {
    @ExceptionHandler(Problem.class)
    ResponseEntity<?> handle(Problem e) {
        return ResponseEntity.status(e.status).body(Map.of("message",e.getMessage()));
    }
}

