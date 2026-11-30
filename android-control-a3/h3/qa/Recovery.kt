package lab.h3

import java.io.File
import org.json.JSONObject

// A different JVM is launched for each attempt. The HTTPS fixture loses the first response.
fun main(args:Array<String>) {
    val journal=File(args[1])
    val record=if(journal.exists()) MissionRequest.restore(journal.readText()) else {
        MissionRequest.create("cancel",JSONObject().put("revision",3)).also { journal.writeText(it.encode()) }
    }
    val response=record.send(Hub(args[0].toInt(),"synthetic-local"),"test-mission")
    check(response.getInt("revision")==4)
}
