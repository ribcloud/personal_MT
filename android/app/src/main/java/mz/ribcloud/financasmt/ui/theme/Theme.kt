package mz.ribcloud.financasmt.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val Background = Color(0xFF090A1A)
val SurfaceDark = Color(0xFF13152C)
val SurfaceVariantDark = Color(0xFF1B1D39)
val BorderSubtle = Color(0xFF1D203D)
val PrimaryPurple = Color(0xFF7E3FF2)
val SuccessGreen = Color(0xFF00D28A)
val ExpensePink = Color(0xFFFF2E93)
val InfoBlue = Color(0xFF00C4FF)
val WarningYellow = Color(0xFFFFB300)
val ErrorRed = Color(0xFFEF4444)
val TextPrimaryColor = Color(0xFFF1F5F9)
val TextMutedColor = Color(0xFF94A3B8)

private val FinancasColorScheme = darkColorScheme(
    primary = PrimaryPurple,
    onPrimary = Color.White,
    primaryContainer = Color(0xFF2B1A5A),
    onPrimaryContainer = Color(0xFFE9DDFF),
    secondary = InfoBlue,
    onSecondary = Color(0xFF00131C),
    tertiary = SuccessGreen,
    onTertiary = Color(0xFF002014),
    background = Background,
    onBackground = TextPrimaryColor,
    surface = SurfaceDark,
    onSurface = TextPrimaryColor,
    surfaceVariant = SurfaceVariantDark,
    onSurfaceVariant = TextMutedColor,
    outline = BorderSubtle,
    error = ErrorRed,
    onError = Color.White
)

@Composable
fun FinancasTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = FinancasColorScheme, content = content)
}
