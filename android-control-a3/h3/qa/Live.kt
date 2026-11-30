package lab.h3
import java.io.File
import java.util.UUID
import org.json.JSONObject

fun main(args:Array<String>){
    val port=args[0].toInt()
    val token=File(args[1]).readText().trim()
    fun client()=Hub(port,token)
    val hub=client()
    check(runCatching { Hub(port,token,"../other") }.exceptionOrNull() is IllegalArgumentException)
    check(runCatching {
        Hub(port,token,"other").request("memory/search",JSONObject().put("query","repository").put("limit",1))
    }.exceptionOrNull()?.message=="HTTP 403")
    fun create()=hub.request("missions",JSONObject().put("goal","Review GitHub repository PR and CI").put("profile","SYNTHETIC_LAB"))
    val createKey=UUID.randomUUID().toString()
    fun recoverCreate()=client().request("missions",JSONObject().put("goal","Review GitHub repository PR and CI").put("profile","SYNTHETIC_LAB"),createKey)
    val job=recoverCreate()
    check(recoverCreate().getString("id")==job.getString("id"))
    fun replay(id:String,name:String,data:JSONObject):JSONObject {
        val saved=MissionRequest.create(name,data).encode()
        val first=MissionRequest.restore(saved).send(client(),id)
        val second=MissionRequest.restore(saved).send(client(),id)
        check(first.getInt("revision")==second.getInt("revision") && first.getString("id")==second.getString("id"))
        return second
    }
    val path="missions/"+job.getString("id")
    val plan=hub.request(path)
    check(!plan.isNull("plan"))
    val nonce=UUID.randomUUID().toString()
    fun body(j:JSONObject)=JSONObject().put("revision",j.getInt("revision")).put("binding",j.get("binding")).put("nonce",nonce)
    val approved=replay(job.getString("id"),"approve",body(plan).put("ttl_seconds",60).put("lab_confirmation",true))
    replay(job.getString("id"),"run",body(approved))
    // Discard the acknowledgement. Reconnect using only the saved mission ID.
    val reopened=client()
    var state=reopened.request(path)
    val deadline=System.currentTimeMillis()+90000
    while(state.getString("state") in setOf("QUEUED","RUNNING") && System.currentTimeMillis()<deadline){
        Thread.sleep(250); state=reopened.request(path)
    }
    check(state.getString("state")=="COMPLETED")
    check(state.getJSONObject("result").getString("verification")=="VERIFIED")
    val entries=reopened.request("memory/search",JSONObject().put("query","repository").put("limit",8)).getJSONArray("entries")
    check((0 until entries.length()).map { entries.getJSONObject(it) }.any {
        it.getString("mission_id")==job.getString("id") && it.getString("status")=="VERIFIED" && it.getString("evidence_hash").length==64
    })
    val second=create()
    check(replay(second.getString("id"),"cancel",JSONObject().put("revision",second.getInt("revision"))).getString("state")=="CANCELLED")
    println("PASS "+job.getString("id")+" COMPLETED VERIFIED; memory confirmed; create/approve/run/cancel receipts replayed; second mission CANCELLED")
}
