package mz.ribcloud.financasmt

import mz.ribcloud.financasmt.data.family.ROLE_ADMIN
import mz.ribcloud.financasmt.data.family.ROLE_MEMBER
import mz.ribcloud.financasmt.data.family.TRANSACTION_EDIT_WINDOW_MS
import mz.ribcloud.financasmt.data.family.TransactionOriginInfo
import mz.ribcloud.financasmt.data.family.checkTransactionMutable
import mz.ribcloud.financasmt.data.family.isAdminOnlyOpType
import mz.ribcloud.financasmt.data.family.isConfigOpType
import mz.ribcloud.financasmt.data.family.isMemberOpType
import mz.ribcloud.financasmt.data.family.normalizeUsername
import mz.ribcloud.financasmt.data.family.parseFamilyProfiles
import mz.ribcloud.financasmt.data.family.parseFamilyVisibility
import mz.ribcloud.financasmt.data.family.resolveAllowedActorIds
import mz.ribcloud.financasmt.data.family.usernameToEmail
import mz.ribcloud.financasmt.data.family.validatePassword
import mz.ribcloud.financasmt.data.family.validateProfileName
import mz.ribcloud.financasmt.data.family.validateUsername
import mz.ribcloud.financasmt.data.family.visibilitySummary
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class FamilyModelsTest {
    @Test
    fun usernameNormalizationAndValidation() {
        assertEquals("joao.silva", normalizeUsername("  João.Silva "))
        assertEquals("joao.silva@familia.financasmt.app", usernameToEmail("João.Silva"))
        assertNull(validateUsername("joao.silva"))
        assertNotNull(validateUsername("ab"))
        assertNotNull(validateUsername("joao@silva"))
        assertNotNull(validateUsername(".joao"))
        assertNotNull(validateUsername("joao..silva"))
        assertNull(validatePassword("exemplo-de-teste"))
        assertNotNull(validatePassword("12345678901234"))
        assertNull(validateProfileName("Ana"))
        assertNotNull(validateProfileName("A"))
    }

    @Test
    fun profilesAreSortedAdminFirstAndKeepTombstones() {
        val raw = mapOf(
            "p2" to mapOf("name" to "Bruno", "username" to "bruno", "role" to "member", "active" to true, "createdAt" to 3L),
            "p1" to mapOf("name" to "Ana", "username" to "ana", "role" to "member", "active" to true, "deleted" to true, "createdAt" to 2L),
            "admin" to mapOf("name" to "Admin", "username" to "admin", "role" to "admin", "active" to true, "createdAt" to 1L),
            "broken" to mapOf("role" to "member")
        )
        val list = parseFamilyProfiles(raw)
        assertEquals(listOf("admin", "p1", "p2"), list.map { it.id })
        assertTrue(list[1].deleted)
    }

    @Test
    fun visibilityResolutionEnforcesAdminAllAndRestricted() {
        val allIds = listOf("admin", "p1", "p2", "p3")
        assertEquals(
            allIds,
            resolveAllowedActorIds(ROLE_ADMIN, "admin", null, allIds)
        )
        assertEquals(
            allIds,
            resolveAllowedActorIds(ROLE_MEMBER, "p1", parseFamilyVisibility(mapOf("mode" to "all")), allIds)
        )
        assertEquals(
            listOf("p1", "p2"),
            resolveAllowedActorIds(
                ROLE_MEMBER,
                "p1",
                parseFamilyVisibility(mapOf("mode" to "restricted", "profileIds" to mapOf("p2" to true, "ghost" to true))),
                allIds
            )
        )
    }

    @Test
    fun visibilitySummaryDescribesSelection() {
        val profiles = parseFamilyProfiles(
            mapOf(
                "p1" to mapOf("name" to "Ana", "role" to "member", "active" to true, "createdAt" to 1L),
                "p2" to mapOf("name" to "Bruno", "role" to "member", "active" to true, "createdAt" to 2L)
            )
        )
        assertEquals(
            "Os seus + Bruno",
            visibilitySummary(
                ROLE_MEMBER,
                "p1",
                parseFamilyVisibility(mapOf("mode" to "restricted", "profileIds" to mapOf("p2" to true))),
                profiles
            )
        )
        assertEquals(
            "Apenas os seus registos",
            visibilitySummary(ROLE_MEMBER, "p1", parseFamilyVisibility(null), profiles)
        )
    }

    @Test
    fun transactionMutabilityGatesOwnershipWindowAndTransfers() {
        val now = 2_000_000_000_000L
        val own = TransactionOriginInfo("expense.create", "p1", now - 1000)
        assertTrue(checkTransactionMutable("p1", own, now, ROLE_MEMBER).allowed)
        assertFalse(checkTransactionMutable("p2", own, now, ROLE_MEMBER).allowed)
        assertFalse(checkTransactionMutable("p1", null, now, ROLE_MEMBER).allowed)
        assertFalse(
            checkTransactionMutable(
                "p1",
                own.copy(clientTs = now - TRANSACTION_EDIT_WINDOW_MS - 1),
                now,
                ROLE_MEMBER
            ).allowed
        )
        assertTrue(
            checkTransactionMutable(
                "p1",
                own.copy(clientTs = now - TRANSACTION_EDIT_WINDOW_MS),
                now,
                ROLE_MEMBER
            ).allowed
        )
        val transfer = own.copy(type = "transfer")
        assertFalse(checkTransactionMutable("p1", transfer, now, ROLE_MEMBER).allowed)
        assertTrue(checkTransactionMutable("p1", transfer, now, ROLE_ADMIN).allowed)
        assertTrue(checkTransactionMutable("admin", transfer, now, ROLE_ADMIN).allowed)
        assertFalse(checkTransactionMutable("admin", own, now, ROLE_ADMIN).allowed)
        assertFalse(
            checkTransactionMutable(
                "admin",
                own.copy(actorProfileId = "admin", clientTs = now - TRANSACTION_EDIT_WINDOW_MS - 1),
                now,
                ROLE_ADMIN
            ).allowed
        )
    }

    @Test
    fun snapshotMergeIsAdminOnlyAndStoredInActorOps() {
        assertFalse(isConfigOpType("snapshot.merge"))
        assertTrue(isAdminOnlyOpType("snapshot.merge"))
        assertFalse(isMemberOpType("snapshot.merge"))
        assertTrue(isConfigOpType("wallet.create"))
        assertFalse(isAdminOnlyOpType("expense.create"))
    }
}
