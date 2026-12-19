package mz.ribcloud.financasmt.ui.theme

import androidx.compose.material3.Typography
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import mz.ribcloud.financasmt.R

val SpaceGrotesk = FontFamily(
    Font(R.font.space_grotesk_regular, FontWeight.Normal),
    Font(R.font.space_grotesk_medium, FontWeight.Medium),
    Font(R.font.space_grotesk_semibold, FontWeight.SemiBold),
    Font(R.font.space_grotesk_bold, FontWeight.Bold)
)

private val DefaultTypography = Typography()

private fun TextStyle.withSpaceGrotesk(): TextStyle = copy(fontFamily = SpaceGrotesk)

val FinancasTypography = Typography(
    displayLarge = DefaultTypography.displayLarge.withSpaceGrotesk(),
    displayMedium = DefaultTypography.displayMedium.withSpaceGrotesk(),
    displaySmall = DefaultTypography.displaySmall.withSpaceGrotesk(),
    headlineLarge = DefaultTypography.headlineLarge.withSpaceGrotesk(),
    headlineMedium = DefaultTypography.headlineMedium.withSpaceGrotesk(),
    headlineSmall = DefaultTypography.headlineSmall.withSpaceGrotesk(),
    titleLarge = DefaultTypography.titleLarge.withSpaceGrotesk(),
    titleMedium = DefaultTypography.titleMedium.withSpaceGrotesk(),
    titleSmall = DefaultTypography.titleSmall.withSpaceGrotesk(),
    bodyLarge = DefaultTypography.bodyLarge.withSpaceGrotesk(),
    bodyMedium = DefaultTypography.bodyMedium.withSpaceGrotesk(),
    bodySmall = DefaultTypography.bodySmall.withSpaceGrotesk(),
    labelLarge = DefaultTypography.labelLarge.withSpaceGrotesk(),
    labelMedium = DefaultTypography.labelMedium.withSpaceGrotesk(),
    labelSmall = DefaultTypography.labelSmall.withSpaceGrotesk()
)
