package lab.h3
import java.io.File
import java.util.UUID
import org.json.JSONObject

fun main(args:Array<String>){
    val port=args[0].toInt()
    val token=File(args[1]).readText().trim()
    fun client()=Hub(port,token)
    val hub=client()
    fun create()=hub.request("missions",JSONObject().put("goal","Review GitHub repository PR and CI").put("profile","SYNTHETIC_LAB"))
    val job=create()
    val path="missions/"+job.getString("id")
    val plan=hub.request(path)
    check(!plan.isNull("plan"))
    val nonce=UUID.randomUUID().toString()
    fun body(j:JSONObject)=JSONObject().put("revision",j.getInt("revision")).put("binding",j.get("binding")).put("nonce",nonce)
    val approved=hub.request(path+"/approve",body(plan).put("ttl_seconds",60).put("lab_confirmation",true))
    hub.request(path+"/run",body(approved))
    // Discard the acknowledgement. Reconnect using only the saved mission ID.
    val reopened=client()
    var state=reopened.request(path)
    val deadline=System.currentTimeMillis()+90000
    while(state.getString("state") in setOf("QUEUED","RUNNING") && System.currentTimeMillis()<deadline){
        Thread.sleep(250); state=reopened.request(path)
    }
    check(state.getString("state")=="COMPLETED")
    check(state.getJSONObject("result").getString("verification")=="VERIFIED")
    val second=create()
    check(hub.request("missions/"+second.getString("id")+"/cancel",JSONObject().put("revision",second.getInt("revision"))).getString("state")=="CANCELLED")
    println("PASS "+job.getString("id")+" COMPLETED VERIFIED; client reopened; second mission CANCELLED")
}
