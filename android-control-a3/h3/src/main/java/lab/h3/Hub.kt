package lab.h3

import java.net.URL
import java.net.Proxy
import java.util.UUID
import javax.net.ssl.HttpsURLConnection
import org.json.JSONObject

class Hub(private val port:Int, private val token:String) {
    init { require(port in 1..65535 && token.isNotBlank()) }
    fun request(path:String, body:JSONObject?=null, key:String=UUID.randomUUID().toString()):JSONObject {
        require(path.matches(Regex("missions(/[a-zA-Z0-9_-]+(/(approve|run|cancel))?)?|memory/search")))
        val url=URL("https://localhost:"+port+"/v1/projects/lab/"+path)
        val c=url.openConnection(Proxy.NO_PROXY) as HttpsURLConnection
        try {
            c.instanceFollowRedirects=false
            c.connectTimeout=5000
            c.readTimeout=20000
            c.setRequestProperty("Authorization","Bearer "+token)
            if(body!=null) {
                c.requestMethod="POST"
                c.doOutput=true
                c.setRequestProperty("Content-Type","application/json")
                c.setRequestProperty("X-Hub-Intent","1")
                c.setRequestProperty("Idempotency-Key",key)
                val bytes=body.toString().toByteArray()
                c.setFixedLengthStreamingMode(bytes.size)
                c.outputStream.use { it.write(bytes) }
            }
            check(c.responseCode==200) { "HTTP "+c.responseCode }
            return JSONObject(c.inputStream.bufferedReader().use { it.readText() })
        } finally { c.disconnect() }
    }
}
