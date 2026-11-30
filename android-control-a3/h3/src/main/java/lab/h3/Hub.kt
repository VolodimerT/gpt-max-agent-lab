package lab.h3

import java.net.URL
import java.net.Proxy
import java.util.UUID
import javax.net.ssl.HttpsURLConnection
import org.json.JSONObject

// Some TLS implementations omit SNI for single-label hosts. H1 selects
// its localhost certificate by SNI, including across adb reverse.
private class LoopbackTls(private val base:javax.net.ssl.SSLSocketFactory):javax.net.ssl.SSLSocketFactory() {
    private fun configure(socket:java.net.Socket):java.net.Socket {
        val tls=socket as javax.net.ssl.SSLSocket
        tls.sslParameters=tls.sslParameters.apply { serverNames=listOf(javax.net.ssl.SNIHostName("localhost")) }
        return tls
    }
    override fun getDefaultCipherSuites()=base.defaultCipherSuites
    override fun getSupportedCipherSuites()=base.supportedCipherSuites
    override fun createSocket()=configure(base.createSocket())
    override fun createSocket(s:java.net.Socket,h:String,p:Int,close:Boolean)=configure(base.createSocket(s,h,p,close))
    override fun createSocket(h:String,p:Int)=configure(base.createSocket(h,p))
    override fun createSocket(h:String,p:Int,l:java.net.InetAddress,q:Int)=configure(base.createSocket(h,p,l,q))
    override fun createSocket(h:java.net.InetAddress,p:Int)=configure(base.createSocket(h,p))
    override fun createSocket(h:java.net.InetAddress,p:Int,l:java.net.InetAddress,q:Int)=configure(base.createSocket(h,p,l,q))
}

class Hub(private val port:Int, private val token:String, private val project:String="lab") {
    init { require(port in 1..65535 && token.isNotBlank() && project.matches(Regex("[a-zA-Z0-9_-]{1,64}"))) }
    fun request(path:String, body:JSONObject?=null, key:String=UUID.randomUUID().toString()):JSONObject {
        require(path.matches(Regex("missions(/[a-zA-Z0-9_-]+(/(approve|run|cancel))?)?|memory/search")))
        val url=URL("https://localhost:"+port+"/v1/projects/"+project+"/"+path)
        val c=url.openConnection(Proxy.NO_PROXY) as HttpsURLConnection
        try {
            c.sslSocketFactory=LoopbackTls(c.sslSocketFactory)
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
