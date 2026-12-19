package mz.ribcloud.financasmt.ui.theme

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowCompat

enum class AppTheme(val label: String, val storageKey: String) {
    LIGHT("Claro", "light"),
    DARK("Escuro", "dark"),
    CLASSIC("Clássico", "classic");

    companion object {
        fun fromStorage(value: String?): AppTheme =
            entries.firstOrNull { it.storageKey == value } ?: LIGHT
    }
}

object AppThemeState {
    private const val PREFS = "financas_mt_theme"
    private const val KEY = "theme"

    var current by mutableStateOf(AppTheme.LIGHT)
        private set

    fun load(context: Context) {
        val stored = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null)
        current = AppTheme.fromStorage(stored)
    }

    fun select(context: Context, theme: AppTheme) {
        current = theme
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY, theme.storageKey)
            .apply()
    }
}

private data class FinancasPalette(
    val isLight: Boolean,
    val background: Color,
    val surface: Color,
    val surfaceVariant: Color,
    val border: Color,
    val accent: Color,
    val primary: Color,
    val onPrimary: Color,
    val success: Color,
    val successButton: Color,
    val onSuccess: Color,
    val expense: Color,
    val info: Color,
    val infoButton: Color,
    val warning: Color,
    val error: Color,
    val errorButton: Color,
    val textPrimary: Color,
    val textMuted: Color,
)

private val LightPalette = FinancasPalette(
    isLight = true,
    background = Color(0xFFFFF8F6),
    surface = Color(0xFFFFF0EE),
    surfaceVariant = Color(0xFFFFF8F6),
    border = Color(0xFFE8D5CF),
    accent = Color(0xFF932C17),
    primary = Color(0xFF932C17),
    onPrimary = Color.White,
    success = Color(0xFF1D6A51),
    successButton = Color(0xFF1D6A51),
    onSuccess = Color.White,
    expense = Color(0xFF932C17),
    info = Color(0xFF005869),
    infoButton = Color(0xFF005869),
    warning = Color(0xFFB45309),
    error = Color(0xFFBA1A1A),
    errorButton = Color(0xFFBA1A1A),
    textPrimary = Color(0xFF241916),
    textMuted = Color(0xFF7A6862),
)

private val DarkPalette = FinancasPalette(
    isLight = false,
    background = Color(0xFF1B110E),
    surface = Color(0xFF251813),
    surfaceVariant = Color(0xFF2F1E18),
    border = Color(0xFF3B2721),
    accent = Color(0xFFF09A82),
    primary = Color(0xFFB03A21),
    onPrimary = Color.White,
    success = Color(0xFF7CC7A8),
    successButton = Color(0xFF1D6A51),
    onSuccess = Color.White,
    expense = Color(0xFFF09A82),
    info = Color(0xFF7FC7D1),
    infoButton = Color(0xFF005869),
    warning = Color(0xFFF0B35A),
    error = Color(0xFFFF9B93),
    errorButton = Color(0xFFBA1A1A),
    textPrimary = Color(0xFFFFF8F6),
    textMuted = Color(0xFFB09A92),
)

private val ClassicPalette = FinancasPalette(
    isLight = false,
    background = Color(0xFF090A1A),
    surface = Color(0xFF13152C),
    surfaceVariant = Color(0xFF1B1D39),
    border = Color(0xFF1D203D),
    accent = Color(0xFF7E3FF2),
    primary = Color(0xFF7E3FF2),
    onPrimary = Color.White,
    success = Color(0xFF00D28A),
    successButton = Color(0xFF00D28A),
    onSuccess = Color(0xFF13152C),
    expense = Color(0xFFFF2E93),
    info = Color(0xFF00C4FF),
    infoButton = Color(0xFF2D60FF),
    warning = Color(0xFFFFB300),
    error = Color(0xFFEF4444),
    errorButton = Color(0xFFEF4444),
    textPrimary = Color(0xFFF1F5F9),
    textMuted = Color(0xFF94A3B8),
)

private fun paletteFor(theme: AppTheme): FinancasPalette = when (theme) {
    AppTheme.LIGHT -> LightPalette
    AppTheme.DARK -> DarkPalette
    AppTheme.CLASSIC -> ClassicPalette
}

private val currentPalette: FinancasPalette get() = paletteFor(AppThemeState.current)

val Background: Color get() = currentPalette.background
val SurfaceDark: Color get() = currentPalette.surface
val SurfaceVariantDark: Color get() = currentPalette.surfaceVariant
val BorderSubtle: Color get() = currentPalette.border
val PrimaryPurple: Color get() = currentPalette.accent
val BrandPrimary: Color get() = currentPalette.primary
val OnBrandPrimary: Color get() = currentPalette.onPrimary
val SuccessGreen: Color get() = currentPalette.success
val SuccessButton: Color get() = currentPalette.successButton
val OnSuccessButton: Color get() = currentPalette.onSuccess
val ExpensePink: Color get() = currentPalette.expense
val InfoBlue: Color get() = currentPalette.info
val InfoButton: Color get() = currentPalette.infoButton
val WarningYellow: Color get() = currentPalette.warning
val ErrorRed: Color get() = currentPalette.error
val ErrorButton: Color get() = currentPalette.errorButton
val TextPrimaryColor: Color get() = currentPalette.textPrimary
val TextMutedColor: Color get() = currentPalette.textMuted

private fun FinancasPalette.toColorScheme() = if (isLight) {
    lightColorScheme(
        primary = primary,
        onPrimary = onPrimary,
        primaryContainer = surfaceVariant,
        onPrimaryContainer = textPrimary,
        secondary = infoButton,
        onSecondary = Color.White,
        secondaryContainer = surfaceVariant,
        onSecondaryContainer = textPrimary,
        tertiary = successButton,
        onTertiary = onSuccess,
        tertiaryContainer = surfaceVariant,
        onTertiaryContainer = textPrimary,
        background = background,
        onBackground = textPrimary,
        surface = surface,
        onSurface = textPrimary,
        surfaceVariant = surfaceVariant,
        onSurfaceVariant = textMuted,
        outline = border,
        error = errorButton,
        onError = Color.White,
        surfaceContainer = surface,
        surfaceContainerHigh = surfaceVariant,
        surfaceContainerHighest = surfaceVariant,
        surfaceContainerLow = surface,
        surfaceContainerLowest = background
    )
} else {
    darkColorScheme(
        primary = primary,
        onPrimary = onPrimary,
        primaryContainer = surfaceVariant,
        onPrimaryContainer = textPrimary,
        secondary = infoButton,
        onSecondary = Color.White,
        secondaryContainer = surfaceVariant,
        onSecondaryContainer = textPrimary,
        tertiary = successButton,
        onTertiary = onSuccess,
        tertiaryContainer = surfaceVariant,
        onTertiaryContainer = textPrimary,
        background = background,
        onBackground = textPrimary,
        surface = surface,
        onSurface = textPrimary,
        surfaceVariant = surfaceVariant,
        onSurfaceVariant = textMuted,
        outline = border,
        error = errorButton,
        onError = Color.White,
        surfaceContainer = surface,
        surfaceContainerHigh = surfaceVariant,
        surfaceContainerHighest = surfaceVariant,
        surfaceContainerLow = surface,
        surfaceContainerLowest = background
    )
}

private fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}

@Composable
fun FinancasTheme(content: @Composable () -> Unit) {
    val palette = paletteFor(AppThemeState.current)
    val view = LocalView.current
    if (!view.isInEditMode) {
        SideEffect {
            val window = view.context.findActivity()?.window ?: return@SideEffect
            window.statusBarColor = palette.background.toArgb()
            window.navigationBarColor = palette.background.toArgb()
            val controller = WindowCompat.getInsetsController(window, view)
            controller.isAppearanceLightStatusBars = palette.isLight
            controller.isAppearanceLightNavigationBars = palette.isLight
        }
    }
    MaterialTheme(
        colorScheme = palette.toColorScheme(),
        typography = FinancasTypography,
        content = content
    )
}
