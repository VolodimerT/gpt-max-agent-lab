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
        if(vault.read("token")!=null) connect() else setup()
    }
    private fun setup(){
        page("Private emulator bridge")
        val port=input("Local HTTPS port")
        val token=input("LAB bearer token").apply { inputType=129; isSaveEnabled=false; importantForAutofill=2 }
        button("Connect"){
            if(port.text.toString().toIntOrNull() !in 1..65535 || token.text.isBlank()) return@button
            vault.save("port",port.text.toString()); vault.save("token",token.text.toString())
            vault.save("scope",uid()); token.text.clear(); connect()
        }
    }
    private fun connect(){
        hub=Hub(vault.read("port")!!.toInt(),vault.read("token")!!)
        scope=vault.read("scope")!!
        home()
    }
    private fun ids()=JSONObject(vault.read(scope) ?: "{}")
    private fun home(){
        page("Mission Control")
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
                vault.save(scope,ids().put(id,it.getString("state")).toString())
                vault.save(scope+"pending",""); refresh(id)
            }
        }
        button("Back"){ home() }
    }
    private fun refresh(id:String)=network(id,{hub.request("missions/"+id)},{detail(it)})
    private fun detail(j:JSONObject){
        val id=j.getString("id"); val state=j.getString("state"); val rev=j.getInt("revision")
        vault.save(scope,ids().put(id,state).toString())
        page(when(state){ "PLANNED"->"Plan Review"; "COMPLETED"->"Results"; else->"Execution" })
        label(id+" · "+state+" · revision "+rev)
        for(k in listOf("plan","progress","error","result")) if(!j.isNull(k)) label(k+"\n"+j.get(k))
        fun action(name:String,data:JSONObject){
            network(id,{hub.request("missions/"+id+"/"+name,data.put("revision",rev))}){ refresh(id) }
        }
        if(state=="PLANNED"){
            button("Review approval"){
                AlertDialog.Builder(this).setTitle("Approve this LAB plan for 60 seconds?")
                    .setMessage("Mission "+id+" · revision "+rev).setNegativeButton("Back",null)
                    .setPositiveButton("Approve"){_,_->
                        val nonce=uid()
                        vault.save(scope+id,JSONObject().put("nonce",nonce).put("revision",rev+1).put("binding",j.get("binding")).toString())
                        action("approve",JSONObject().put("binding",j.get("binding")).put("nonce",nonce).put("ttl_seconds",60).put("lab_confirmation",true))
                    }.show()
            }
            val grant=JSONObject(vault.read(scope+id)?:"{}")
            if(grant.optInt("revision")==rev && grant.optString("binding")==j.optString("binding"))
                button("Run approved LAB mission"){ action("run",JSONObject().put("binding",j.get("binding")).put("nonce",grant.get("nonce"))) }
        }
        if(state !in setOf("CANCELLED","COMPLETED")) button("Cancel mission"){ action("cancel",JSONObject()) }
        button("Refresh status"){ refresh(id) }; button("Mission Control"){ home() }
    }
    private fun memory(){
        page("Memory"); val term=input("Search goal")
        button("Search"){
            val q=term.text.toString()
            network(call={hub.request("memory/search",JSONObject().put("query",q).put("limit",8))}){memory(); label(it.toString(2))}
        }
        button("Mission Control"){ home() }
    }
    override fun onDestroy(){ worker.shutdown(); super.onDestroy() }
}
