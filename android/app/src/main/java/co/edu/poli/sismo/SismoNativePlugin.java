// Nota de Transparencia: Código generado/refactorizado con asistencia de IA Generativa (Claude Code) bajo la Política ODTI012 del CCS. Requiere supervisión y validación humana permanente.
package co.edu.poli.sismo;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Build;
import android.os.PowerManager;
import android.provider.ContactsContract;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.speech.tts.TextToSpeech;
import android.view.WindowManager;
import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import java.util.Locale;

/**
 * Puente entre la app web y Android: señales de alerta en segundo plano (AlertService),
 * pantalla encendida, accesos de SOS (widget y acceso rápido) y compartir el CSV de métricas.
 */
@CapacitorPlugin(
    name = "SismoNative",
    permissions = { @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }) }
)
public class SismoNativePlugin extends Plugin {

    /** Enlace del acceso rápido: abre SISMO con el diálogo de SOS. */
    static final Uri SOS_URI = Uri.parse("sismo://sos");
    /** Enlace del segundo toque del widget: la alerta se activa sin diálogo (ya se confirmó con el doble toque). */
    static final Uri SOS_NOW_URI = Uri.parse("sismo://sos-ahora");

    // ---------- Señales ----------

    private void sendToService(String action, boolean start) {
        Context ctx = getContext();
        // Una orden de detener no debe arrancar el servicio si no está corriendo.
        if (!start && !AlertService.isAnyActive()) return;
        Intent intent = new Intent(ctx, AlertService.class).setAction(action);
        if (start) ContextCompat.startForegroundService(ctx, intent);
        else ctx.startService(intent);
    }

    @PluginMethod
    public void startSiren(PluginCall call) {
        if (AlertService.sirenOn) {
            call.resolve();
            return;
        }
        Intent intent = new Intent(getContext(), AlertService.class)
            .setAction(AlertService.ACTION_START_SIREN)
            .putExtra(AlertService.EXTRA_SOUND, call.getString("sound", "sirena"));
        ContextCompat.startForegroundService(getContext(), intent);
        call.resolve();
    }

    // ---------- Modo atrapado ----------

    @PluginMethod
    public void startTrapped(PluginCall call) {
        Integer interval = call.getInt("intervalMs", 180_000);
        Intent intent = new Intent(getContext(), AlertService.class)
            .setAction(AlertService.ACTION_START_TRAPPED)
            .putExtra(AlertService.EXTRA_INTERVAL_MS, interval != null ? interval.longValue() : 180_000L);
        ContextCompat.startForegroundService(getContext(), intent);
        call.resolve();
    }

    @PluginMethod
    public void stopTrapped(PluginCall call) {
        sendToService(AlertService.ACTION_STOP_TRAPPED, false);
        call.resolve();
    }

    /** Brillo de la ventana: 0–1, o -1 para volver al del sistema. */
    @PluginMethod
    public void setBrightness(PluginCall call) {
        Double level = call.getDouble("level", -1.0);
        float value = level == null || level < 0 ? WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE : (float) Math.min(1.0, level);
        getActivity().runOnUiThread(() -> {
            WindowManager.LayoutParams lp = getActivity().getWindow().getAttributes();
            lp.screenBrightness = value;
            getActivity().getWindow().setAttributes(lp);
        });
        call.resolve();
    }

    // ---------- Batería ----------

    @PluginMethod
    public void getBattery(PluginCall call) {
        BatteryManager bm = (BatteryManager) getContext().getSystemService(Context.BATTERY_SERVICE);
        JSObject ret = new JSObject();
        if (bm == null) {
            call.reject("Batería no disponible.");
            return;
        }
        ret.put("level", bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY));
        ret.put("charging", bm.isCharging());
        call.resolve(ret);
    }

    // ---------- Lectura en voz alta ----------

    private TextToSpeech tts;
    private boolean ttsReady = false;

    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text", "");
        if (text == null || text.isEmpty()) {
            call.reject("Texto vacío.");
            return;
        }
        // Idioma de la voz (etiqueta BCP-47, p. ej. "en-US"); por defecto español de Colombia.
        String lang = call.getString("lang", "es-CO");
        Locale locale = Locale.forLanguageTag(lang == null || lang.isEmpty() ? "es-CO" : lang);
        if (locale.getLanguage().isEmpty()) locale = new Locale("es", "CO");
        final Locale voice = locale;
        if (tts == null) {
            tts = new TextToSpeech(getContext(), status -> {
                ttsReady = status == TextToSpeech.SUCCESS;
                if (ttsReady) {
                    applyVoice(voice);
                    tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "sismo");
                }
            });
            call.resolve();
            return;
        }
        if (!ttsReady) {
            call.reject("La voz del sistema no está disponible.");
            return;
        }
        applyVoice(voice);
        tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "sismo");
        call.resolve();
    }

    /** Fija la voz del idioma pedido; si el motor no la tiene, usa el idioma base (p. ej. "en" para "en-US"). */
    private void applyVoice(Locale locale) {
        int res = tts.setLanguage(locale);
        if (res == TextToSpeech.LANG_MISSING_DATA || res == TextToSpeech.LANG_NOT_SUPPORTED) {
            tts.setLanguage(new Locale(locale.getLanguage()));
        }
    }

    @PluginMethod
    public void stopSpeaking(PluginCall call) {
        if (tts != null) tts.stop();
        call.resolve();
    }

    @PluginMethod
    public void isSpeaking(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("speaking", tts != null && tts.isSpeaking());
        call.resolve(ret);
    }

    @Override
    protected void handleOnDestroy() {
        if (tts != null) {
            tts.shutdown();
            tts = null;
        }
        super.handleOnDestroy();
    }

    // ---------- Importar contacto de la agenda ----------

    /**
     * Abre el selector de contactos del sistema. No requiere el permiso READ_CONTACTS:
     * el sistema concede acceso temporal solo al contacto elegido.
     */
    @PluginMethod
    public void pickContact(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_PICK, ContactsContract.CommonDataKinds.Phone.CONTENT_URI);
        startActivityForResult(call, intent, "pickContactResult");
    }

    @ActivityCallback
    private void pickContactResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject ret = new JSObject();
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            ret.put("cancelled", true);
            call.resolve(ret);
            return;
        }
        String[] projection = {
            ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
            ContactsContract.CommonDataKinds.Phone.NUMBER,
        };
        try (Cursor c = getContext().getContentResolver().query(data.getData(), projection, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                ret.put("cancelled", false);
                ret.put("name", c.getString(0));
                ret.put("phone", c.getString(1));
                call.resolve(ret);
                return;
            }
        } catch (SecurityException e) {
            call.reject("Sin acceso al contacto elegido.");
            return;
        }
        ret.put("cancelled", true);
        call.resolve(ret);
    }

    // ---------- Cifrado local con el Android Keystore (ficha médica) ----------

    private static final String KEYSTORE = "AndroidKeyStore";
    private static final String VAULT_ALIAS = "sismo_medical_v1";
    private static final int GCM_IV_BYTES = 12;
    private static final int GCM_TAG_BITS = 128;

    /** Llave AES-256 que nunca sale del Keystore; se crea la primera vez y se borra al desinstalar la app. */
    private SecretKey vaultKey() throws Exception {
        KeyStore ks = KeyStore.getInstance(KEYSTORE);
        ks.load(null);
        if (ks.containsAlias(VAULT_ALIAS)) {
            return ((KeyStore.SecretKeyEntry) ks.getEntry(VAULT_ALIAS, null)).getSecretKey();
        }
        KeyGenerator gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE);
        gen.init(new KeyGenParameterSpec.Builder(VAULT_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build());
        return gen.generateKey();
    }

    /** {text} -> {data}: Base64 de IV (12 bytes) + texto cifrado con AES-256-GCM (incluye la etiqueta de 128 bits). */
    @PluginMethod
    public void encryptText(PluginCall call) {
        String text = call.getString("text");
        if (text == null) {
            call.reject("Falta el texto.");
            return;
        }
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, vaultKey()); // el Keystore genera un IV aleatorio
            byte[] iv = cipher.getIV();
            byte[] ct = cipher.doFinal(text.getBytes(StandardCharsets.UTF_8));
            byte[] out = new byte[iv.length + ct.length];
            System.arraycopy(iv, 0, out, 0, iv.length);
            System.arraycopy(ct, 0, out, iv.length, ct.length);
            JSObject ret = new JSObject();
            ret.put("data", Base64.encodeToString(out, Base64.NO_WRAP));
            call.resolve(ret);
        } catch (Exception e) {
            // Sin detalles del contenido en el mensaje: solo el tipo de error.
            call.reject("No se pudo cifrar: " + e.getClass().getSimpleName());
        }
    }

    /** {data} -> {text}. Falla si el dato fue alterado o si la llave ya no existe (p. ej. tras reinstalar). */
    @PluginMethod
    public void decryptText(PluginCall call) {
        String data = call.getString("data");
        if (data == null) {
            call.reject("Falta el dato cifrado.");
            return;
        }
        try {
            byte[] in = Base64.decode(data, Base64.NO_WRAP);
            if (in.length <= GCM_IV_BYTES) throw new IllegalArgumentException("corto");
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, vaultKey(), new GCMParameterSpec(GCM_TAG_BITS, in, 0, GCM_IV_BYTES));
            byte[] plain = cipher.doFinal(in, GCM_IV_BYTES, in.length - GCM_IV_BYTES);
            JSObject ret = new JSObject();
            ret.put("text", new String(plain, StandardCharsets.UTF_8));
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("No se pudo descifrar: " + e.getClass().getSimpleName());
        }
    }

    @PluginMethod
    public void stopSiren(PluginCall call) {
        sendToService(AlertService.ACTION_STOP_SIREN, false);
        call.resolve();
    }

    @PluginMethod
    public void startTorch(PluginCall call) {
        if (AlertService.findFlashCamera(getContext()) == null) {
            call.reject("Este dispositivo no tiene flash.", "NO_FLASH");
            return;
        }
        sendToService(AlertService.ACTION_START_TORCH, true);
        call.resolve();
    }

    @PluginMethod
    public void stopTorch(PluginCall call) {
        sendToService(AlertService.ACTION_STOP_TORCH, false);
        call.resolve();
    }

    @PluginMethod
    public void startVibration(PluginCall call) {
        sendToService(AlertService.ACTION_START_VIBRATION, true);
        call.resolve();
    }

    @PluginMethod
    public void stopVibration(PluginCall call) {
        sendToService(AlertService.ACTION_STOP_VIBRATION, false);
        call.resolve();
    }

    @PluginMethod
    public void stopAll(PluginCall call) {
        sendToService(AlertService.ACTION_STOP_ALL, false);
        call.resolve();
    }

    /** Estado real de las señales (p. ej. si se silenció desde la notificación). */
    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("siren", AlertService.sirenOn);
        ret.put("torch", AlertService.torchOn);
        ret.put("vibration", AlertService.vibrationOn);
        ret.put("trapped", AlertService.trappedOn);
        ret.put("hasFlash", AlertService.findFlashCamera(getContext()) != null);
        call.resolve(ret);
    }

    // ---------- Pantalla encendida ----------

    @PluginMethod
    public void setKeepScreenOn(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        });
        call.resolve();
    }

    // ---------- Mostrar sobre la pantalla de bloqueo ----------

    /**
     * Durante una alerta, SISMO se muestra encima de la pantalla bloqueada (y la enciende) para que
     * rescatistas vean la ficha médica sin desbloquear. Al finalizar se desactiva.
     */
    @PluginMethod
    public void setShowWhenLocked(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity().runOnUiThread(() -> {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
                getActivity().setShowWhenLocked(on);
                getActivity().setTurnScreenOn(on);
            } else {
                int flags = WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON;
                if (on) getActivity().getWindow().addFlags(flags);
                else getActivity().getWindow().clearFlags(flags);
            }
        });
        call.resolve();
    }

    /**
     * Enciende la pantalla aunque esté apagada (p. ej. al detectar una caída) para que se vea el aviso
     * «¿Está bien?». Usa un WakeLock de pantalla con ACQUIRE_CAUSES_WAKEUP durante unos segundos;
     * junto con setShowWhenLocked el aviso queda visible sobre la pantalla de bloqueo.
     */
    @SuppressWarnings("deprecation")
    @PluginMethod
    public void wakeScreen(PluginCall call) {
        PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        if (pm != null) {
            PowerManager.WakeLock wl = pm.newWakeLock(
                PowerManager.SCREEN_BRIGHT_WAKE_LOCK | PowerManager.ACQUIRE_CAUSES_WAKEUP | PowerManager.ON_AFTER_RELEASE,
                "sismo:despertar"
            );
            wl.acquire(10_000L);
        }
        call.resolve();
    }

    // ---------- Permiso de notificaciones (Android 13+) ----------

    @PluginMethod
    public void requestNotifications(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || getPermissionState("notifications") == PermissionState.GRANTED) {
            resolveNotifications(call);
            return;
        }
        requestPermissionForAlias("notifications", call, "notificationsCallback");
    }

    @PermissionCallback
    private void notificationsCallback(PluginCall call) {
        resolveNotifications(call);
    }

    private void resolveNotifications(PluginCall call) {
        JSObject ret = new JSObject();
        boolean granted = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU
            || getPermissionState("notifications") == PermissionState.GRANTED;
        ret.put("granted", granted);
        call.resolve(ret);
    }

    // ---------- Accesos de SOS (widget y acceso rápido) ----------

    /** Devuelve y consume la acción con la que se abrió la app ("sos", "sos_now" o null). */
    @PluginMethod
    public void consumeLaunchAction(PluginCall call) {
        JSObject ret = new JSObject();
        Intent intent = getActivity().getIntent();
        String action = intent != null ? launchAction(intent.getData()) : null;
        if (action != null) intent.setData(null);
        ret.put("action", action);
        call.resolve(ret);
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        String action = intent != null ? launchAction(intent.getData()) : null;
        if (action == null) return;
        intent.setData(null);
        JSObject data = new JSObject();
        data.put("immediate", "sos_now".equals(action));
        notifyListeners("sosRequested", data, true);
    }

    private static String launchAction(Uri uri) {
        if (SOS_NOW_URI.equals(uri)) return "sos_now";
        if (SOS_URI.equals(uri)) return "sos";
        return null;
    }

    // ---------- Compartir CSV ----------

    @PluginMethod
    public void shareCsv(PluginCall call) {
        String filename = call.getString("filename", "sismo-metricas.csv");
        String content = call.getString("content", "");
        // Solo un nombre de archivo simple: evita rutas fuera de la caché.
        if (filename == null || !filename.matches("[A-Za-z0-9._-]{1,80}")) {
            call.reject("Nombre de archivo no válido.");
            return;
        }
        try {
            File dir = new File(getContext().getCacheDir(), "export");
            if (!dir.exists() && !dir.mkdirs()) throw new IOException("No se pudo crear la carpeta.");
            File file = new File(dir, filename);
            try (FileOutputStream out = new FileOutputStream(file)) {
                out.write(content.getBytes(StandardCharsets.UTF_8));
            }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
            Intent send = new Intent(Intent.ACTION_SEND)
                .setType("text/csv")
                .putExtra(Intent.EXTRA_STREAM, uri)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(Intent.createChooser(send, "Exportar métricas"));
            call.resolve();
        } catch (IOException | IllegalArgumentException e) {
            call.reject("No se pudo exportar: " + e.getMessage());
        }
    }
}
