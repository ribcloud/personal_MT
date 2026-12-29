package mz.ribcloud.financasmt

import mz.ribcloud.financasmt.update.UpdateRepository
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class UpdatePolicyTest {
    private val url = "https://github.com/ribcloud/personal_MT/releases/download/android-v1.5.9/financas-mt-1.5.9.apk"
    private val hash = "a".repeat(64)

    @Test fun onlyProjectAssetsWithConsistentVersion() {
        assertTrue(UpdateRepository.validRelease(url, hash))
        assertFalse(UpdateRepository.validRelease(url.replace("https:", "http:"), hash))
        assertFalse(UpdateRepository.validRelease(url.replace("ribcloud", "outro"), hash))
        assertFalse(UpdateRepository.validRelease(url.replace("v1.5.9", "v1.6.0"), hash))
    }

    @Test fun missingOrInvalidDigestIsRejected() {
        assertFalse(UpdateRepository.validRelease(url, ""))
        assertFalse(UpdateRepository.validRelease(url, "z".repeat(64)))
        assertFalse(UpdateRepository.verifySha256(File("absent"), ""))
    }
}
