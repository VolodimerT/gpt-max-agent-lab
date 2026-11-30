package lab.h3

import android.content.SharedPreferences
import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.*
import javax.crypto.spec.GCMParameterSpec

class Vault(context:Context) {
    private val prefs=context.getSharedPreferences("private",0)
    private val key:SecretKey by lazy {
        val store=KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        store.getKey("h3",null) as? SecretKey ?: KeyGenerator.getInstance("AES","AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder("h3",KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes("GCM").setEncryptionPaddings("NoPadding").build())
        }.generateKey()
    }
    fun save(name:String,value:String) = write(mapOf(name to value))
    fun write(values:Map<String,String?>) {
        commitEncrypted(prefs.edit(),values) { value ->
            val cipher=Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE,key) }
            Base64.encodeToString(cipher.iv+cipher.doFinal(value.toByteArray(Charsets.UTF_8)),Base64.NO_WRAP)
        }
    }
    fun read(name:String):String? {
        val bytes=prefs.getString(name,null)?.let { Base64.decode(it,Base64.NO_WRAP) } ?: return null
        val c=Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.DECRYPT_MODE,key,GCMParameterSpec(128,bytes,0,12))
        return String(c.doFinal(bytes,12,bytes.size-12),Charsets.UTF_8)
    }
}


internal fun commitEncrypted(editor:SharedPreferences.Editor, changes:Map<String,String?>, encrypt:(String)->String) {
    for ((name,value) in changes) {
        if(value==null) editor.remove(name) else editor.putString(name,encrypt(value))
    }
    check(editor.commit()) { "private_state_commit_failed" }
}
