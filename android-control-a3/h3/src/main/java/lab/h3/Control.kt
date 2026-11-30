package lab.h3

import android.app.Activity
import android.app.AlertDialog
import android.os.Bundle
import android.view.WindowManager
import android.widget.*
import org.json.JSONObject
import java.util.UUID
import java.util.concurrent.Executors

class Control:Activity() {
    private lateinit var box:LinearLayout
    private lateinit var vault:Vault
    private lateinit var hub:Hub
    private val worker=Executors.newSingleThreadExecutor()
    private var scope=""
    private fun uid()=UUID.randomUUID().toString()
    private fun page(title:String) {
        box.removeAllViews()
        label(title)
        label("SYNTHETIC_LAB · SECURITY_HOLD")
    }
    private fun label(s:String){ box.addView(TextView(this).apply { text=s; setTextIsSelectable(true) }) }
    private fun input(h:String)=EditText(this).apply { hint=h; box.addView(this) }
    private fun button(s:String,action:()->Unit){ box.addView(Button(this).apply { text=s; setOnClickListener { action() } }) }
    override fun onCreate(state:Bundle?) {
        super.onCreate(state)
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        vault=Vault(this)
        box=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL; setPadding(24,48,24,24) }
        setContentView(ScrollView(this).apply { addView(box) })
        if(vault.read("port")?.toIntOrNull() in 1..65535 && !vault.read("token").isNullOrBlank() && !vault.read("scope").isNullOrBlank()) connect() else setup()
    }
    private fun setup(){
        page("Private LAB connection")
        val port=input("Local HTTPS port").apply { setText(vault.read("port") ?: "8443") }
        val project=input("Hub project").apply { setText(vault.read("project") ?: "lab") }
        val token=input("LAB bearer token").apply { inputType=129; isSaveEnabled=false; importantForAutofill=2 }
        button("Connect"){
            if(port.text.toString().toIntOrNull() !in 1..65535 || token.text.isBlank()) return@button
            val projectId=project.text.toString()
            if(!projectId.matches(Regex("[a-zA-Z0-9_-]{1,64}"))) return@button
            val profiles=JSONObject(vault.read("profiles") ?: "{}")
            val oldPort=vault.read("port")
            val oldToken=vault.read("token")
            val oldScope=vault.read("scope")
            if(oldScope!=null && oldPort!=null && oldToken!=null)
                profiles.put(profileId(oldPort,vault.read("project") ?: "lab",oldToken),oldScope)
            val identity=profileId(port.text.toString(),projectId,token.text.toString())
            val nextScope=profiles.optString(identity).ifEmpty { uid() }
            profiles.put(identity,nextScope)
            vault.write(mapOf("port" to port.text.toString(),"token" to token.text.toString(),
                "project" to projectId,"scope" to nextScope,"profiles" to profiles.toString()))
            token.text.clear()
            connect()
        }
    }
    private fun profileId(port:String,project:String,token:String):String {
        val encoded=org.json.JSONArray(listOf(port,project,token)).toString().toByteArray(Charsets.UTF_8)
        return java.security.MessageDigest.getInstance("SHA-256").digest(encoded).joinToString("") { "%02x".format(it) }
    }
    private fun connect(){
        hub=Hub(vault.read("port")!!.toInt(),vault.read("token")!!,vault.read("project") ?: "lab")
        scope=vault.read("scope")!!
        val last=vault.read(scope+"selected")
        when {
            !vault.read(scope+"pending").isNullOrBlank() -> create()
            last!=null && ids().has(last) -> refresh(last)
            else -> home()
        }
    }
    private fun ids()=JSONObject(vault.read(scope) ?: "{}")
    private fun home(){
        page("Mission Control")
        label("Project "+(vault.read("project") ?: "lab")+" · canonical LAB worker")
        if(!vault.read(scope+"pending").isNullOrBlank()) button("Recover pending creation"){ create() }
        val list=ids()
        list.keys().forEach { id -> button(list.getString(id)+" · "+id){ refresh(id) } }
        button("New Mission"){ create() }
        button("Memory"){ memory() }
        button("Connection"){ setup() }
    }
    private fun network(id:String?=null, call:()->JSONObject, show:(JSONObject)->Unit){
        page("Contacting H1")
        worker.execute {
            try {
                val response=call()
                runOnUiThread { if(!isDestroyed) show(response) }
            } catch(e:Exception){
                val status=if(id!=null) runCatching { hub.request("missions/"+id) }.getOrNull() else null
                runOnUiThread {
                    if(!isDestroyed){
                        if(status!=null) detail(status) else home()
                        label("Request failed or acknowledgement unknown. "+(e.message?.takeIf { it.matches(Regex("HTTP [0-9]{3}")) } ?: "Check private connection."))
                    }
                }
            }
        }
    }
    private fun create(){
        page("New Mission")
        val goal=input("Goal")
        val pending=vault.read(scope+"pending").orEmpty()
        val intent=if(pending.isEmpty()) JSONObject() else JSONObject(pending)
        if(intent.has("goal")){ goal.setText(intent.getString("goal")); goal.isEnabled=false }
        button(if(intent.has("key")) "Recover original creation request" else "Plan mission"){
            val text=goal.text.toString()
            if(text.isBlank() || text.length>2048)return@button
            val key=intent.optString("key").ifEmpty { uid() }
            vault.save(scope+"pending",JSONObject().put("key",key).put("goal",text).toString())
            network(call={hub.request("missions",JSONObject().put("goal",text).put("profile","SYNTHETIC_LAB"),key)}){
                val id=it.getString("id")
                vault.write(mapOf(scope to ids().put(id,it.getString("state")).toString(),scope+"selected" to id,scope+"pending" to null)); refresh(id)
            }
        }
        button("Back"){ home() }
    }
    private fun refresh(id:String){
        vault.save(scope+"selected",id)
        network(id,{hub.request("missions/"+id)},{detail(it)})
    }
    private fun detail(j:JSONObject){
        val id=j.getString("id"); val state=j.getString("state"); val rev=j.getInt("revision")
        vault.write(mapOf(scope to ids().put(id,state).toString(),scope+"selected" to id))
        page(when(state){ "PLANNED"->"Plan Review"; "COMPLETED"->"Results"; else->"Execution" })
        label(id+" · "+state+" · revision "+rev)
        label("Project "+j.getString("project")+" · "+j.getString("actor")+" · "+j.getString("profile"))
        if(j.optBoolean("cancel_requested")) label("Cancellation requested")
        val snapshot=j.optJSONObject("result") ?: j.optJSONObject("progress")
        val steps=(snapshot?.optJSONObject("plan") ?: j.optJSONObject("plan"))?.optJSONArray("steps")
        if(steps!=null) for(index in 0 until steps.length()){
            val step=steps.getJSONObject(index)
            label(step.optString("operation")+" · "+step.optString("status"))
        }
        if(!j.isNull("error")) label("Blocker: "+j.getString("error"))
        if(snapshot!=null) {
            label("Verification: "+snapshot.optString("verification","UNVERIFIED"))
            val report=snapshot.optJSONObject("report")
            if(report!=null) label(report.toString(2).take(8192))
            label("Evidence receipts: "+(snapshot.optJSONArray("evidence")?.length() ?: 0))
        }
        val slot=scope+id+"-request"
        fun submit(intent:MissionRequest){
            val name=intent.name
            val data=intent.data
            network(id,{intent.send(hub,id)}){
                val changes=mutableMapOf<String,String?>(slot to null)
                if(name=="approve") changes[scope+id]=JSONObject().put("nonce",data.getString("nonce"))
                    .put("revision",it.getInt("revision")).put("binding",data.getString("binding")).toString()
                vault.write(changes)
                refresh(id)
            }
        }
        fun action(name:String,data:JSONObject){
            val intent=MissionRequest.create(name,data.put("revision",rev))
            vault.save(slot,intent.encode())
            submit(intent)
        }
        val pending=vault.read(slot)?.let { MissionRequest.restore(it) }
        if(pending!=null){
            label("Unconfirmed request: "+pending.name)
            button("Retry exact request"){ submit(pending) }
            button("Discard local retry and refresh"){
                vault.write(mapOf(slot to null))
                refresh(id)
            }
            button("Refresh status"){ refresh(id) }
            return
        }
        if(state=="PLANNED"){
            button("Review approval"){
                AlertDialog.Builder(this).setTitle("Approve this LAB plan for 60 seconds?")
                    .setMessage("Mission "+id+" · revision "+rev).setNegativeButton("Back",null)
                    .setPositiveButton("Approve"){_,_->
                        val nonce=uid()
                        action("approve",JSONObject().put("binding",j.get("binding")).put("nonce",nonce).put("ttl_seconds",60).put("lab_confirmation",true))
                    }.show()
            }
            val grant=JSONObject(vault.read(scope+id)?:"{}")
            if(grant.optInt("revision")==rev && grant.optString("binding")==j.optString("binding"))
                button("Run approved LAB mission"){ action("run",JSONObject().put("binding",j.get("binding")).put("nonce",grant.get("nonce"))) }
        }
        if(state !in setOf("CANCELLED","COMPLETED")) button("Cancel mission"){ action("cancel",JSONObject()) }
        button("Refresh status"){ refresh(id) }; button("Mission Control"){ vault.write(mapOf(scope+"selected" to null)); home() }
    }
    private fun memory(){
        page("Memory"); val term=input("Search goal")
        button("Search"){
            val q=term.text.toString()
            network(call={hub.request("memory/search",JSONObject().put("query",q).put("limit",8))}){memory(); label(it.toString(2))}
        }
        button("Mission Control"){ vault.write(mapOf(scope+"selected" to null)); home() }
    }
    override fun onDestroy(){ worker.shutdown(); super.onDestroy() }
}
