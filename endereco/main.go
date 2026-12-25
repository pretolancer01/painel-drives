// Cria o endereço do painel na internet, com nome próprio (painel-drives.<sua-rede>.ts.net).
// É um aparelho separado no Tailscale: não usa nem altera o Tailscale instalado no computador.
package main

import (
	"context"
	"flag"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"time"

	"tailscale.com/tsnet"
)

var linkDeLogin = regexp.MustCompile(`https://login\.tailscale\.com/\S+`)

func main() {
	nome := flag.String("nome", "painel-drives", "nome do aparelho no Tailscale")
	destino := flag.String("destino", "http://127.0.0.1:8788", "porta externa do painel")
	dados := flag.String("dados", "", "pasta de dados do painel")
	vigiado := flag.Bool("vigiado", false, "fecha quando a entrada padrão fechar (o painel saiu)")
	flag.Parse()
	if *dados == "" {
		log.Fatal("falta -dados")
	}
	arqEndereco, arqLogin := filepath.Join(*dados, "endereco.txt"), filepath.Join(*dados, "login.txt")
	registro := filepath.Join(*dados, "endereco.log")
	if i, err := os.Stat(registro); err == nil && i.Size() > 1e6 {
		os.Remove(registro)
	}
	if f, err := os.OpenFile(registro, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600); err == nil {
		log.SetOutput(f)
	}
	parar := func(oque string, err error) {
		os.Remove(arqEndereco)
		log.Fatalf("ERRO %s: %v", oque, err)
	}
	os.Remove(arqEndereco)
	os.Remove(arqLogin)
	if *vigiado {
		go func() {
			io.Copy(io.Discard, os.Stdin)
			log.Print("o painel fechou")
			os.Remove(arqEndereco)
			os.Exit(0)
		}()
	}

	s := &tsnet.Server{
		Hostname: *nome,
		Dir:      filepath.Join(*dados, "rede"),
		Logf:     func(string, ...any) {},
		UserLogf: func(f string, a ...any) {
			if l := linkDeLogin.FindString(fmt.Sprintf(f, a...)); l != "" {
				os.WriteFile(arqLogin, []byte(l), 0o600)
				log.Print("esperando autorização no Tailscale")
			}
		},
	}
	defer s.Close()
	if _, err := s.Up(context.Background()); err != nil {
		parar("ao entrar no Tailscale", err)
	}
	os.Remove(arqLogin)
	ln, err := s.ListenFunnel("tcp", ":443")
	if err != nil {
		parar("ao abrir o endereço", err)
	}
	dominios := s.CertDomains()
	if len(dominios) == 0 {
		parar("no certificado", io.ErrUnexpectedEOF)
	}
	alvo, err := url.Parse(*destino)
	if err != nil {
		parar("no destino", err)
	}
	proxy := &httputil.ReverseProxy{
		Rewrite: func(r *httputil.ProxyRequest) {
			r.SetURL(alvo)
			r.Out.Host = r.In.Host
			r.SetXForwarded()
		},
		ErrorHandler: func(w http.ResponseWriter, r *http.Request, err error) {
			http.Error(w, "O painel esta desligado no computador.", http.StatusBadGateway)
		},
		ErrorLog: log.New(io.Discard, "", 0),
	}
	os.WriteFile(arqEndereco, []byte("https://"+dominios[0]), 0o600)
	log.Print("endereço ligado: ", dominios[0])
	srv := &http.Server{Handler: proxy, ReadHeaderTimeout: 20 * time.Second, IdleTimeout: 2 * time.Minute, ErrorLog: log.New(io.Discard, "", 0)}
	parar("no servidor", srv.Serve(ln))
}
