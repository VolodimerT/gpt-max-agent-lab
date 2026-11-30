package lab.h3

import org.json.JSONObject
import java.util.UUID

/** Persist the entire envelope before POST. Reopening it must preserve the receipt identity. */
class MissionRequest private constructor(val name:String, val key:String, val data:JSONObject) {
    fun encode()=JSONObject().put("name",name).put("key",key).put("data",data).toString()

    fun send(hub:Hub, mission:String)=hub.request("missions/"+mission+"/"+name,data,key)

    companion object {
        fun create(name:String,data:JSONObject):MissionRequest {
            require(name in setOf("approve","run","cancel"))
            return MissionRequest(name,UUID.randomUUID().toString(),data)
        }
        fun restore(text:String):MissionRequest {
            val record=JSONObject(text)
            val name=record.getString("name")
            require(name in setOf("approve","run","cancel"))
            return MissionRequest(name,UUID.fromString(record.getString("key")).toString(),record.getJSONObject("data"))
        }
    }
}
