// StoryGame Builder — настольная оболочка (один исполняемый файл).
// Приложение целиком встроено в бинарник и раздаётся локальным сервером
// на 127.0.0.1; интерфейс открывается в системном браузере.
//
// Важно про обновление: новый exe не должен «прилипать» к уже запущенному
// прежнему экземпляру. Сверяются и версия, и метка сборки; чужой экземпляр
// останавливается, и порт занимает текущий бинарник.
package main

import (
	"bytes"
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"
)

//go:embed web
var assets embed.FS

/* Имя приложения, порт и папка данных зависят от того, каким файлом запущен exe:
   StoryGameBuilder — конструктор, StoryGamePlayer — плеер без карты и сцен. */
var appName = "StoryGame Builder"

const appVersion = "1.5.13"
const buildStamp = "2026-12-22.1"
const credit = "Инструмент для ваших игровых идей (с) 2026"
/* Провайдер текстовой модели: OpenAI-совместимый API chad.
   Ключ приходит от интерфейса в заголовке X-AI-Key и дальше не сохраняется. */
const aiBaseURL = "https://ask.chadgpt.ru/api/v1"
const aiTimeout = 90 * time.Second

const basePortBuilder = 47121
const basePortPlayer = 47221
const portTries = 40

var basePort = basePortBuilder
var dataFolder = "StoryGameBuilder"
var playerMode = false

var logger *log.Logger
var srv *http.Server
var indexHash = ""

/* ---------------- служебные пути и метки ---------------- */

func cacheDir() string {
	dir, err := os.UserCacheDir()
	if err != nil {
		dir = os.TempDir()
	}
	dir = filepath.Join(dir, dataFolder)
	_ = os.MkdirAll(dir, 0o755)
	return dir
}

/* exe называется ...Player... — работаем как плеер: стартовая страница player.html */
func detectPlayerMode() bool {
	base := strings.ToLower(filepath.Base(exePath()))
	return strings.Contains(base, "player") || strings.Contains(base, "плеер")
}

func exePath() string {
	p, err := os.Executable()
	if err != nil {
		return "?"
	}
	if abs, err := filepath.Abs(p); err == nil {
		return abs
	}
	return p
}


/* папка, рядом с которой программа ищет файлы игр: папка exe, иначе рабочий каталог */
func programDir() string {
	if exe, err := os.Executable(); err == nil {
		return filepath.Dir(exe)
	}
	if wd, err := os.Getwd(); err == nil {
		return wd
	}
	return "."
}

func gameFileNextToExe(name string) (string, error) {
	if name == "" || name != path.Base(name) {
		return "", os.ErrNotExist
	}
	candidates := []string{
		filepath.Join(programDir(), filepath.FromSlash(name)),
		filepath.Join(programDir(), "game", filepath.FromSlash(name)),
	}
	for _, p := range candidates {
		if st, err := os.Stat(p); err == nil && !st.IsDir() {
			return p, nil
		}
	}
	return "", os.ErrNotExist
}

/* файл игры отдаётся как есть: без сжатия по дороге, с поддержкой диапазонов для докачки */
func serveGameFile(w http.ResponseWriter, r *http.Request, file string) {
	f, err := os.Open(file)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "application/x-storygame")
	w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate")
	w.Header().Set("Accept-Ranges", "bytes")
	http.ServeContent(w, r, path.Base(file), st.ModTime(), f)
}

func embeddedIndexHash() string {
	b, err := fs.ReadFile(assets, "web/index.html")
	if err != nil {
		return ""
	}
	sum := sha256.Sum256(b)
	return "sha256:" + hex.EncodeToString(sum[:8])
}

func logInit() {
	dir := cacheDir()
	f, err := os.OpenFile(filepath.Join(dir, "app.log"), os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o644)
	if err != nil {
		logger = log.New(os.Stderr, "", log.LstdFlags)
		return
	}
	logger = log.New(f, "", log.LstdFlags)
	logger.Printf("--- start %s v%s build %s (%s/%s) pid %d", appName, appVersion, buildStamp, runtime.GOOS, runtime.GOARCH, os.Getpid())
	logger.Printf("--- exe %s | ui %s", exePath(), indexHash)
}

func writeVersionFile(port int, url string) {
	lines := []string{
		appName,
		"version: " + appVersion,
		"build: " + buildStamp,
		"exe: " + exePath(),
		"pid: " + strconv.Itoa(os.Getpid()),
		"port: " + strconv.Itoa(port),
		"url: " + url,
		"started: " + time.Now().Format(time.RFC3339),
		"ui (index.html): " + indexHash,
		"log: " + filepath.Join(cacheDir(), "app.log"),
		"",
		"Если этот файл создан только что, а интерфейс выглядит прежним —",
		"браузер открыл другой адрес или работает прежний экземпляр.",
		"Проверьте строку url выше и строку version ниже.",
	}
	body := strings.Join(lines, "\r\n") + "\r\n"
	_ = os.WriteFile(filepath.Join(cacheDir(), "version.txt"), []byte(body), 0o644)
	if dir := filepath.Dir(exePath()); dir != "" {
		_ = os.WriteFile(filepath.Join(dir, "StoryGameBuilder-version.txt"), []byte(body), 0o644)
	}
}

/* ---------------- HTTP ---------------- */

/* proxyAI пересылает запрос к провайдеру со стороны сервера: браузер не может
   ходить туда напрямую (провайдер не отдаёт CORS-заголовок для чужих источников).
   /api/ai/chat  — POST, тело как у OpenAI chat/completions
   /api/ai/models — GET, список моделей аккаунта
   Ключ авторизации: X-AI-Key (в логи не пишется). */
func proxyAI(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Type", "application/json; charset=utf-8")

	tail := strings.TrimPrefix(r.URL.Path, "/api/ai/")
	var target, method string
	switch tail {
	case "chat":
		target, method = aiBaseURL+"/chat/completions", http.MethodPost
	case "models":
		target, method = aiBaseURL+"/models", http.MethodGet
	default:
		http.Error(w, `{"error":{"message":"unknown ai endpoint"}}`, http.StatusNotFound)
		return
	}
	if r.Method != method {
		http.Error(w, `{"error":{"message":"method not allowed"}}`, http.StatusMethodNotAllowed)
		return
	}
	key := strings.TrimSpace(r.Header.Get("X-AI-Key"))
	if key == "" {
		http.Error(w, `{"error":{"message":"no api key"}}`, http.StatusUnauthorized)
		return
	}

	var body []byte
	if method == http.MethodPost {
		var err error
		body, err = io.ReadAll(io.LimitReader(r.Body, 4<<20))
		if err != nil {
			http.Error(w, `{"error":{"message":"cannot read request"}}`, http.StatusBadRequest)
			return
		}
	}

	req, err := http.NewRequest(method, target, bytes.NewReader(body))
	if err != nil {
		http.Error(w, `{"error":{"message":"cannot build request"}}`, http.StatusInternalServerError)
		return
	}
	req.Header.Set("Authorization", "Bearer "+key)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")

	client := &http.Client{Timeout: aiTimeout}
	resp, err := client.Do(req)
	if err != nil {
		logger.Printf("ai proxy: %v", err)
		w.WriteHeader(http.StatusBadGateway)
		_ = json.NewEncoder(w).Encode(map[string]any{
			"error": map[string]string{"message": "нет связи с провайдером: " + err.Error(), "type": "network"},
		})
		return
	}
	defer resp.Body.Close()
	data, _ := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	w.WriteHeader(resp.StatusCode)
	_, _ = w.Write(data)
}

func withMime(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// интерфейс не кэшируется: после замены exe браузер обязан взять новые файлы
		w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate")
		w.Header().Set("Pragma", "no-cache")
		w.Header().Set("Expires", "0")
		w.Header().Set("X-App-Version", appVersion)
		w.Header().Set("X-App-Build", buildStamp)
		switch strings.ToLower(path.Ext(r.URL.Path)) {
		case ".storygame":
			w.Header().Set("Content-Type", "application/octet-stream")
		case ".md":
			w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		case ".js":
			w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
		case ".css":
			w.Header().Set("Content-Type", "text/css; charset=utf-8")
		case ".ico":
			w.Header().Set("Content-Type", "image/x-icon")
		}
		next.ServeHTTP(w, r)
	})
}

type instance struct {
	OK      bool
	Version string
	Build   string
	PID     int
}

// probe опрашивает порт: работает ли там настольная версия и какая сборка.
func probe(port int) instance {
	c := http.Client{Timeout: 500 * time.Millisecond}
	resp, err := c.Get(fmt.Sprintf("http://127.0.0.1:%d/api/ping", port))
	if err != nil {
		return instance{}
	}
	defer resp.Body.Close()
	var v struct {
		Desktop bool   `json:"desktop"`
		Version string `json:"version"`
		Build   string `json:"build"`
		PID     int    `json:"pid"`
	}
	if json.NewDecoder(resp.Body).Decode(&v) != nil || !v.Desktop {
		return instance{}
	}
	return instance{OK: true, Version: v.Version, Build: v.Build, PID: v.PID}
}

// quitInstance просит запущенный экземпляр освободить порт и ждёт результат.
func quitInstance(port int) bool {
	c := http.Client{Timeout: 900 * time.Millisecond}
	resp, err := c.Post(fmt.Sprintf("http://127.0.0.1:%d/api/quit", port), "application/json", nil)
	if err == nil {
		resp.Body.Close()
	}
	for i := 0; i < 30; i++ {
		time.Sleep(120 * time.Millisecond)
		if !probe(port).OK {
			return true
		}
	}
	return false
}

func browseURL(port int) string {
	// ?v= отсекает кэш и показывает в адресной строке, какая сборка открыта
	return fmt.Sprintf("http://127.0.0.1:%d/?v=%s-%s", port, appVersion, buildStamp)
}

func listenOn(port int) (net.Listener, error) {
	var lastErr error
	for attempt := 0; attempt < 5; attempt++ {
		ln, err := net.Listen("tcp", "127.0.0.1:"+strconv.Itoa(port))
		if err == nil {
			return ln, nil
		}
		lastErr = err
		time.Sleep(150 * time.Millisecond)
	}
	return nil, lastErr
}

func openBrowser(url string) error {
	switch runtime.GOOS {
	case "windows":
		return exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
	case "darwin":
		return exec.Command("open", url).Start()
	default:
		return exec.Command("xdg-open", url).Start()
	}
}

func diagnose() {
	var b strings.Builder
	b.WriteString(appName + "\r\n")
	b.WriteString("version: " + appVersion + "\r\n")
	b.WriteString("build: " + buildStamp + "\r\n")
	b.WriteString("exe: " + exePath() + "\r\n")
	b.WriteString("pid: " + strconv.Itoa(os.Getpid()) + "\r\n")
	b.WriteString("go: " + runtime.Version() + " " + runtime.GOOS + "/" + runtime.GOARCH + "\r\n")
	b.WriteString("ui (index.html): " + indexHash + "\r\n")
	b.WriteString("cache: " + cacheDir() + "\r\n")
	b.WriteString("\r\nзанятые порты:\r\n")
	found := 0
	for i := 0; i < portTries; i++ {
		if info := probe(basePort + i); info.OK {
			found++
			b.WriteString(fmt.Sprintf("  %d: v%s build %s pid %d\r\n", basePort+i, info.Version, info.Build, info.PID))
		}
	}
	if found == 0 {
		b.WriteString("  (нет запущенных экземпляров)\r\n")
	}
	body := b.String()
	targets := []string{filepath.Join(cacheDir(), "diag.txt")}
	if dir := filepath.Dir(exePath()); dir != "" {
		targets = append(targets, filepath.Join(dir, "StoryGameBuilder-diag.txt"))
	}
	for _, t := range targets {
		_ = os.WriteFile(t, []byte(body), 0o644)
	}
	fmt.Print(body)
}

func main() {
	noBrowser := flag.Bool("no-browser", false, "не открывать браузер при запуске")
	port := flag.Int("port", 0, "порт локального сервера (по умолчанию подбирается автоматически)")
	diag := flag.Bool("diagnose", false, "записать сведения о сборке рядом с exe и выйти")
	flag.Parse()

	playerMode = detectPlayerMode()
	if playerMode {
		appName = "StoryGame Player"
		basePort = basePortPlayer
		dataFolder = "StoryGamePlayer"
	}

	indexHash = embeddedIndexHash()
	logInit()

	if *diag {
		diagnose()
		return
	}

	// Уже запущено? Тогда важно, ЧТО именно запущено.
	// Свой экземпляр (та же версия и та же сборка) — просто открываем окно.
	// Любой другой — останавливаем, иначе браузер покажет прежний интерфейс,
	// хотя файл exe уже заменён.
	if *port == 0 {
		for i := 0; i < portTries; i++ {
			info := probe(basePort + i)
			if !info.OK {
				continue
			}
			if info.Version == appVersion && info.Build == buildStamp {
				url := browseURL(basePort + i)
				logger.Printf("already running same build: %s", url)
				if !*noBrowser {
					_ = openBrowser(url)
				}
				return
			}
			logger.Printf("port %d holds v%s build %s (pid %d); replacing with v%s build %s",
				basePort+i, info.Version, info.Build, info.PID, appVersion, buildStamp)
			if quitInstance(basePort + i) {
				logger.Printf("old instance stopped, taking port %d", basePort+i)
			} else {
				logger.Printf("old instance did not stop; will use a free port")
			}
			break
		}
	}

	sub, err := fs.Sub(assets, "web")
	if err != nil {
		logger.Fatal(err)
	}

	mux := http.NewServeMux()
	mux.HandleFunc("/api/ping", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"desktop": true, "app": appName, "version": appVersion, "build": buildStamp,
			"pid": os.Getpid(), "exe": exePath(), "ui": indexHash, "credit": credit,
		})
	})
	mux.HandleFunc("/api/quit", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "POST only", http.StatusMethodNotAllowed)
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_, _ = w.Write([]byte(`{"ok":true}`))
		go func() {
			time.Sleep(250 * time.Millisecond)
			logger.Printf("quit requested from ui")
			if srv != nil {
				_ = srv.Close()
			}
			os.Exit(0)
		}()
	})
	mux.HandleFunc("/api/ai/", func(w http.ResponseWriter, r *http.Request) {
		proxyAI(w, r)
	})

	root := withMime(http.FileServer(http.FS(sub)))
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		/* игра, лежащая рядом с exe: /game.storygame и любой другой *.storygame из папки
		   программы. Интерфейс встроен в бинарник, а файл игры — снаружи, поэтому его
		   можно заменить, не пересобирая плеер (вариант «игра на сервере, платформа отдельно»). */
		if name := strings.TrimPrefix(r.URL.Path, "/"); strings.HasSuffix(strings.ToLower(name), ".storygame") &&
			name == path.Base(name) {
			if file, err := gameFileNextToExe(name); err == nil {
				serveGameFile(w, r, file)
				return
			}
		}
		if playerMode && (r.URL.Path == "/" || r.URL.Path == "/index.html") {
			r2 := r.Clone(r.Context())
			r2.URL.Path = "/player.html"
			root.ServeHTTP(w, r2)
			return
		}
		root.ServeHTTP(w, r)
	})

	start := func(p int) {
		ln, err := listenOn(p)
		if err != nil {
			logger.Printf("listen %d: %v", p, err)
			return
		}
		srv = &http.Server{Handler: mux}
		url := browseURL(p)
		logger.Printf("listening %s", url)
		writeVersionFile(p, url)
		if !*noBrowser {
			go func() {
				time.Sleep(200 * time.Millisecond)
				if err := openBrowser(url); err != nil {
					logger.Printf("open browser: %v", err)
				}
			}()
		}
		if err := srv.Serve(ln); err != nil && err != http.ErrServerClosed {
			logger.Fatalf("serve: %v", err)
		}
	}

	if *port != 0 {
		start(*port)
		return
	}
	for i := 0; i < portTries; i++ {
		p := basePort + i
		ln, err := listenOn(p)
		if err != nil {
			continue
		}
		srv = &http.Server{Handler: mux}
		url := browseURL(p)
		logger.Printf("listening %s", url)
		writeVersionFile(p, url)
		if !*noBrowser {
			go func(u string) {
				time.Sleep(200 * time.Millisecond)
				if err := openBrowser(u); err != nil {
					logger.Printf("open browser: %v", err)
				}
			}(url)
		}
		if err := srv.Serve(ln); err != nil && err != http.ErrServerClosed {
			logger.Fatalf("serve: %v", err)
		}
		return
	}
	logger.Fatalf("no free port in %d..%d", basePort, basePort+portTries-1)
}
