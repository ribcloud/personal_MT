package mz.ribcloud.financasmt

import mz.ribcloud.financasmt.update.UpdateRepository
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class UpdatePolicyTest {
    private val github = "https://github.com/ribcloud/personal_MT/releases/download/android-v1.5.9/financas-mt-1.5.9.apk"
    private val store = "https://personal-mt.store/Financas-MT.apk"
    private val url = if (BuildConfig.BUILD_TYPE == "staging") store else github
    private val hash = "a".repeat(64)

    @Test fun onlyProjectAssetsWithConsistentVersion() {
        assertTrue(UpdateRepository.validRelease(url, hash))
        assertFalse(UpdateRepository.validRelease(url.replace("https:", "http:"), hash))
        assertFalse(UpdateRepository.validRelease(github.replace("ribcloud", "outro"), hash))
        assertFalse(UpdateRepository.validRelease(github.replace("v1.5.9", "v1.6.0"), hash))
        assertFalse(UpdateRepository.validRelease(if (url == store) github else store, hash))
        assertFalse(UpdateRepository.validRelease(store.replace("store/", "store.example/"), hash))
        assertFalse(UpdateRepository.validRelease("$store?external=1", hash))
    }

    @Test fun storeManifestIsBoundToPackageAndVersion() {
        if (BuildConfig.BUILD_TYPE != "staging") return
        assertTrue(UpdateRepository.manifestUrl == "https://personal-mt.store/android-latest.json")
        val manifest = org.json.JSONObject()
            .put("packageName", BuildConfig.APPLICATION_ID)
            .put("versionCode", BuildConfig.VERSION_CODE + 1)
            .put("versionName", "1.2.3")
            .put("sha256", hash).put("apkUrl", store).put("size", 1234)
        fun parse() = UpdateRepository.parseManifest(manifest.toString())
        assertTrue(UpdateRepository.isNewer(requireNotNull(parse())))
        manifest.put("versionCode", BuildConfig.VERSION_CODE)
        assertFalse(UpdateRepository.isNewer(requireNotNull(parse())))
        manifest.put("packageName", "mz.ribcloud.financasmt")
        assertTrue(parse() == null)
        manifest.put("packageName", BuildConfig.APPLICATION_ID).put("size", 0)
        assertTrue(parse() == null)
        manifest.put("size", 1234).put("sha256", "")
        assertTrue(parse() == null)
    }

    @Test fun missingOrInvalidDigestIsRejected() {
        assertFalse(UpdateRepository.validRelease(url, ""))
        assertFalse(UpdateRepository.validRelease(url, "z".repeat(64)))
        assertFalse(UpdateRepository.verifySha256(File("absent"), ""))
    }
}
