package lab.h3

import android.content.SharedPreferences
import java.lang.reflect.Proxy

// Exercise the production batch function against the Android Editor interface.
fun main(){
    var commits=0
    val staged=mutableMapOf<String,String?>()
    var accept=true
    val editor=Proxy.newProxyInstance(SharedPreferences.Editor::class.java.classLoader,
        arrayOf(SharedPreferences.Editor::class.java)) { proxy, method, args ->
        when(method.name){
            "remove" -> { staged[args[0] as String]=null; proxy }
            "putString" -> { staged[args[0] as String]=args[1] as String; proxy }
            "commit" -> { commits++; accept }
            else -> error("unexpected Editor operation")
        }
    } as SharedPreferences.Editor
    val profile=mapOf("port" to "8443","token" to "fixture","scope" to "one")
    check(runCatching { commitEncrypted(editor,profile){ if(it=="fixture") error("crypto failure") else it } }.isFailure)
    check(commits==0)
    staged.clear()
    commitEncrypted(editor,profile){ "encrypted-"+it }
    check(commits==1 && staged.keys==profile.keys && staged.values.all { it!!.startsWith("encrypted-") })
    staged.clear()
    commitEncrypted(editor,mapOf("pending" to null,"selected" to "task")){ "encrypted-"+it }
    check(commits==2 && staged==mapOf("pending" to null,"selected" to "encrypted-task"))
    accept=false
    check(runCatching { commitEncrypted(editor,profile){ it } }.exceptionOrNull()?.message=="private_state_commit_failed")
    println("PASS profile single commit, precommit encryption failure, pending/selected batch and failed commit")
}
