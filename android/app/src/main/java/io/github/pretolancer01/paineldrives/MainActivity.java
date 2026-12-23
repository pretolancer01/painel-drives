package io.github.pretolancer01.paineldrives;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Painel Drives para Android: abre o painel que roda no computador do dono.
 * O endereço não vem no aplicativo; ele chega pelo QR code e fica guardado só neste celular.
 */
public class MainActivity extends Activity {
    private static final Pattern ENDERECO = Pattern.compile("^[a-z0-9-]+(\\.[a-z0-9-]+)*\\.ts\\.net(:\\d{1,5})?$");
    private static final Pattern CODIGO = Pattern.compile("^[A-Za-z0-9_-]{20,64}$");
    private static final int ESCOLHER = 41;

    private final Handler relogio = new Handler(Looper.getMainLooper());
    private SharedPreferences guardado;
    private FrameLayout raiz;
    private WebView web;
    private View aviso;
    private View telaCheia;
    private WebChromeClient.CustomViewCallback fimTelaCheia;
    private ValueCallback<Uri[]> escolha;
    private Uri[] recebidas; // vindas do "Compartilhar", esperando o usuário confirmar

    @Override
    protected void onCreate(Bundle salvo) {
        super.onCreate(salvo);
        guardado = getSharedPreferences("painel", Context.MODE_PRIVATE);
        raiz = new FrameLayout(this);
        setContentView(raiz);
        criarWeb();
        if (!tratar(getIntent())) abrir();
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        tratar(i);
    }

    private String endereco() { return guardado.getString("endereco", null); }

    private void abrir() {
        if (endereco() == null) {
            mostrarAviso("Falta autorizar este celular", "No computador, abra o Painel Drives, vá em Contas e clique em \"Autorizar celular\".\n\nDepois, aponte a câmera deste celular para o QR code, abra o link e toque em \"Abrir no aplicativo\".", null, null);
        } else {
            esconderAviso();
            web.loadUrl("https://" + endereco() + "/");
        }
    }

    /** Devolve true quando já cuidou de abrir a página. */
    private boolean tratar(Intent i) {
        if (i == null || (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return false;
        Uri u = i.getData();
        if (Intent.ACTION_VIEW.equals(i.getAction()) && u != null && "paineldrives".equals(u.getScheme()) && u.isHierarchical()) {
            String novo = u.getQueryParameter("host");
            String codigo = u.getQueryParameter("codigo");
            if (novo == null || codigo == null || !ENDERECO.matcher(novo).matches() || !CODIGO.matcher(codigo).matches()) {
                Toast.makeText(this, "Este código não é do Painel Drives.", Toast.LENGTH_LONG).show();
                return false;
            }
            if (endereco() == null || endereco().equals(novo)) { autorizar(novo, codigo); return true; }
            // impede que um link malicioso troque o painel sem o dono perceber
            new AlertDialog.Builder(this).setTitle("Trocar de painel?")
                .setMessage("Este aplicativo já usa " + endereco() + ".\n\nTrocar para " + novo + "? Só aceite se você acabou de ler o QR code no seu computador.")
                .setPositiveButton("Trocar", (d, b) -> autorizar(novo, codigo)).setNegativeButton("Cancelar", null).show();
            return false;
        }
        List<Uri> l = new ArrayList<>();
        if (Intent.ACTION_SEND.equals(i.getAction())) {
            Uri um = i.getParcelableExtra(Intent.EXTRA_STREAM);
            if (um != null) l.add(um);
        } else if (Intent.ACTION_SEND_MULTIPLE.equals(i.getAction())) {
            List<Uri> varias = i.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (varias != null) l.addAll(varias);
        } else return false;
        l.removeIf(x -> x == null || !"content".equals(x.getScheme()));
        if (l.isEmpty()) { Toast.makeText(this, "Só dá para enviar fotos e arquivos.", Toast.LENGTH_LONG).show(); return false; }
        recebidas = l.toArray(new Uri[0]);
        if (web.getUrl() != null && endereco() != null) { oferecerRecebidas(20); return true; }
        return false;
    }

    private void autorizar(String novo, String codigo) {
        guardado.edit().putString("endereco", novo).apply();
        esconderAviso();
        web.loadUrl("https://" + novo + "/parear#" + codigo);
    }

    /** A página pode ainda estar carregando ou pedindo a senha, por isso tenta algumas vezes. */
    private void oferecerRecebidas(int tentativas) {
        relogio.removeCallbacksAndMessages(null);
        if (recebidas == null || tentativas <= 0) return;
        web.evaluateJavascript("window.receberDoCelular ? (window.receberDoCelular(" + recebidas.length + "), 1) : 0", r -> {
            if (!"1".equals(r)) relogio.postDelayed(() -> oferecerRecebidas(tentativas - 1), 500);
        });
    }

    @SuppressLint("SetJavaScriptEnabled") // só abre o painel do próprio dono
    private void criarWeb() {
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.fundo));
        raiz.addView(web, 0, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true); // necessário para enviar as fotos escolhidas
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setUserAgentString(s.getUserAgentString() + " PainelDrivesApp/1 (" + Build.MODEL.replaceAll("[^A-Za-z0-9 ._-]", "") + ")");
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        web.setDownloadListener((url, ua, disposicao, mime, tamanho) -> baixar(url, ua, disposicao, mime));

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest p) {
                Uri u = p.getUrl();
                if ("https".equals(u.getScheme()) && u.getEncodedAuthority() != null && u.getEncodedAuthority().equals(endereco())) return false;
                if ("paineldrives".equals(u.getScheme())) recebidas = null; // tocou em Cancelar
                else if ("https".equals(u.getScheme()) && p.hasGesture()) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException e) { /* sem navegador */ }
                }
                return true;
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                CookieManager.getInstance().flush();
                oferecerRecebidas(20);
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest p, WebResourceError e) {
                if (p.isForMainFrame()) semConexao();
            }

            @Override
            public void onReceivedHttpError(WebView v, WebResourceRequest p, WebResourceResponse r) {
                if (p.isForMainFrame() && r.getStatusCode() >= 500) semConexao();
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                raiz.removeView(web);
                web.destroy();
                escolha = null;
                criarWeb();
                abrir();
                return true;
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> volta, FileChooserParams p) {
                if (escolha != null) escolha.onReceiveValue(null);
                escolha = null;
                if (recebidas != null) {
                    Uri[] prontas = recebidas;
                    recebidas = null;
                    volta.onReceiveValue(prontas);
                    return true;
                }
                escolha = volta;
                new AlertDialog.Builder(MainActivity.this)
                    .setItems(new String[]{"Fotos e vídeos", "Arquivos"}, (d, qual) -> escolher(qual == 0))
                    .setOnCancelListener(d -> responder(null)).show();
                return true;
            }

            @Override
            public void onReceivedTitle(WebView v, String titulo) {
                if (titulo != null && titulo.startsWith("Enviando")) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            }

            @Override
            public void onShowCustomView(View v, CustomViewCallback fim) {
                if (telaCheia != null) { fim.onCustomViewHidden(); return; }
                telaCheia = v;
                fimTelaCheia = fim;
                v.setBackgroundColor(0xFF000000);
                raiz.addView(v, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            }

            @Override
            public void onHideCustomView() {
                if (telaCheia == null) return;
                raiz.removeView(telaCheia);
                telaCheia = null;
                fimTelaCheia.onCustomViewHidden();
            }
        });
    }

    private void escolher(boolean fotos) {
        Intent i;
        if (fotos && Build.VERSION.SDK_INT >= 33) {
            i = new Intent(MediaStore.ACTION_PICK_IMAGES).putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, MediaStore.getPickImagesMaxLimit());
        } else {
            i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            if (fotos) i.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"image/*", "video/*"});
        }
        try { startActivityForResult(i, ESCOLHER); } catch (ActivityNotFoundException e) {
            responder(null);
            Toast.makeText(this, "Este celular não abriu a escolha de arquivos.", Toast.LENGTH_LONG).show();
        }
    }

    @Override
    protected void onActivityResult(int pedido, int resultado, Intent d) {
        super.onActivityResult(pedido, resultado, d);
        if (pedido != ESCOLHER) return;
        if (resultado != RESULT_OK || d == null) { responder(null); return; }
        List<Uri> l = new ArrayList<>();
        ClipData c = d.getClipData();
        if (c != null) for (int i = 0; i < c.getItemCount(); i++) l.add(c.getItemAt(i).getUri());
        else if (d.getData() != null) l.add(d.getData());
        responder(l.isEmpty() ? null : l.toArray(new Uri[0]));
    }

    private void responder(Uri[] arquivos) {
        if (escolha != null) escolha.onReceiveValue(arquivos);
        escolha = null;
    }

    private void baixar(String url, String ua, String disposicao, String mime) {
        Uri u = Uri.parse(url);
        if (!"https".equals(u.getScheme()) || !String.valueOf(u.getEncodedAuthority()).equals(endereco())) return;
        Matcher m = Pattern.compile("filename\\*=UTF-8''([^;]+)").matcher(disposicao == null ? "" : disposicao);
        String nome = (m.find() ? Uri.decode(m.group(1)) : "arquivo").replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").replaceAll("^\\.+", "_");
        try {
            DownloadManager.Request r = new DownloadManager.Request(u)
                .setTitle(nome).setMimeType(mime)
                .addRequestHeader("Cookie", CookieManager.getInstance().getCookie(url)).addRequestHeader("User-Agent", ua)
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, nome);
            getSystemService(DownloadManager.class).enqueue(r);
            Toast.makeText(this, "Baixando para a pasta Downloads…", Toast.LENGTH_SHORT).show();
        } catch (RuntimeException e) {
            Toast.makeText(this, "Não consegui baixar este arquivo.", Toast.LENGTH_LONG).show();
        }
    }

    private void semConexao() {
        mostrarAviso("O painel não respondeu", "Confira se o celular tem internet e se o computador está ligado, com o Painel Drives aberto pelo atalho.", "Tentar de novo", this::abrir);
    }

    private void mostrarAviso(String titulo, String texto, String botao, Runnable acao) {
        esconderAviso();
        int p = Math.round(28 * getResources().getDisplayMetrics().density);
        LinearLayout l = new LinearLayout(this);
        l.setOrientation(LinearLayout.VERTICAL);
        l.setGravity(Gravity.CENTER);
        l.setPadding(p, p, p, p);
        l.setBackgroundColor(getColor(R.color.fundo));
        l.setClickable(true);
        TextView t = new TextView(this);
        t.setText(titulo);
        t.setTextSize(22);
        t.setGravity(Gravity.CENTER);
        t.setTextColor(getColor(R.color.texto));
        TextView c = new TextView(this);
        c.setText(texto);
        c.setTextSize(16);
        c.setGravity(Gravity.CENTER);
        c.setPadding(0, p / 2, 0, p);
        c.setTextColor(getColor(R.color.texto));
        l.addView(t);
        l.addView(c);
        if (botao != null) {
            Button b = new Button(this);
            b.setText(botao);
            b.setOnClickListener(v -> acao.run());
            l.addView(b, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        }
        aviso = l;
        raiz.addView(l, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    private void esconderAviso() {
        if (aviso != null) raiz.removeView(aviso);
        aviso = null;
    }

    @Override
    @SuppressLint("GestureBackNavigation")
    public void onBackPressed() {
        if (telaCheia != null) { web.getWebChromeClient().onHideCustomView(); return; }
        // fecha a foto aberta; se não houver, volta de aba ou deixa o aplicativo em segundo plano
        web.evaluateJavascript("(()=>{const d=[...document.querySelectorAll('dialog[open]')].pop(); if(d){d.close(d.id==='recebidas'?'cancelar':''); return 1} return 0})()", r -> {
            if ("1".equals(r)) return;
            if (aviso == null && web.canGoBack()) web.goBack(); else moveTaskToBack(true);
        });
    }

    @Override
    protected void onDestroy() {
        relogio.removeCallbacksAndMessages(null);
        web.destroy();
        super.onDestroy();
    }
}
