(function () {
  // Keys follow Regions.groups to keep popup and content scripts in sync.
  const labels = {
    en: [
      "Translate areas|Content only|Full translation|Immersion|Custom|Original|Translate|Bilingual|Hover for translation|Content|People|Time & counts|Interface|My dictionary|Save|Type or import TXT. One entry per line. Separate the term and translation with a space. A term alone stays unchanged.|Translation is off",
      "Home titles|Video title|Description|Recommendations|Search results|Search suggestions|Comments|Replies|Posts|Articles|Episodes|Tags|Danmaku|Subtitles",
      "Uploader names|Usernames|@mentions|Profile bios|Levels & badges|IP location",
      "Publish time|Dates|Relative time|Duration|Views|Likes, coins & saves|Followers & following",
      "Top navigation|Categories|Sidebar|Player controls|Player menus|Tooltips|Notifications|Creator Center|Tab title|Ads|Other text"
    ],
    zh: [
      "翻译范围|仅翻译内容|全部翻译|沉浸阅读|自定义|保留原文|仅译文|双语|原文 · 悬停看译文|阅读内容|用户信息|时间与数据|网站界面|我的词典|保存|手写和 TXT 格式相同，每行一条。原词和译文用空格分开。只写原词则保留原文。|翻译总开关已关闭",
      "首页视频标题|播放页标题|视频简介|相关推荐|搜索结果标题|搜索建议|评论正文|评论回复|动态正文|专栏文章|分集标题|视频标签|弹幕|视频字幕",
      "UP 主名|用户名|@ 提及|个性签名|等级与勋章|IP 属地",
      "发布时间|日期|相对时间（如 3 小时前）|视频时长|播放量|点赞、投币及收藏数|粉丝及关注数",
      "顶部导航栏|分区名称|侧边栏|播放器控件|播放器设置菜单|悬浮提示|消息通知|创作中心|浏览器标签页标题|广告与推广|其他未识别文字"
    ],
    fr: [
      "Zones à traduire|Contenu seul|Tout traduire|Immersion|Personnalisé|Original|Traduction|Bilingue|Original → traduction|Contenu|Profils|Dates et chiffres|Interface|Mon dictionnaire|Enregistrer|Saisie ou TXT. Un terme et sa traduction par ligne, séparés par un espace. Un terme seul reste inchangé.|Traduction désactivée",
      "Titres de l’accueil|Titre vidéo|Description|Suggestions vidéo|Résultats|Suggestions de recherche|Commentaires|Réponses|Publications|Articles|Épisodes|Tags|Danmaku|Sous-titres",
      "Créateurs|Noms d’utilisateur|@mentions|Bios|Niveaux et badges|Région IP",
      "Publication|Dates|Temps relatif|Durée|Vues|J’aime, pièces et favoris|Abonnés et abonnements",
      "Navigation|Catégories|Barre latérale|Commandes vidéo|Menus vidéo|Infobulles|Notifications|Espace créateur|Titre de l’onglet|Publicités|Autres textes"
    ],
    ja: [
      "翻訳範囲|本文のみ|すべて翻訳|没入モード|カスタム|原文|訳文|二言語|原文・ホバーで訳文|コンテンツ|ユーザー情報|日時と件数|画面表示|マイ辞書|保存|手入力も TXT も1行に1件。原語と訳語をスペースで区切ります。原語だけなら翻訳しません。|翻訳はオフです",
      "ホームの動画名|動画タイトル|説明|おすすめ|検索結果|検索候補|コメント|返信|投稿|記事|エピソード|タグ|弾幕|字幕",
      "投稿者名|ユーザー名|@メンション|自己紹介|レベルとバッジ|IP 地域",
      "投稿日時|日付|相対時刻|再生時間|再生数|いいね・コイン・保存数|フォロワー・フォロー数",
      "ナビゲーション|カテゴリ|サイドバー|プレーヤー操作|プレーヤー設定|ツールチップ|通知|クリエイター画面|タブタイトル|広告|その他"
    ],
    ru: [
      "Области перевода|Только контент|Перевести всё|Погружение|Свой режим|Оригинал|Перевод|Два языка|Оригинал → перевод|Контент|Профили|Время и числа|Интерфейс|Мой словарь|Сохранить|Ввод и TXT. Одна запись на строку. Перевод через пробел. Без перевода слово сохраняется.|Перевод выключен",
      "Главная|Заголовок видео|Описание|Рекомендации|Результаты поиска|Подсказки поиска|Комментарии|Ответы|Публикации|Статьи|Эпизоды|Теги|Данмаку|Субтитры",
      "Имена авторов|Имена пользователей|@упоминания|О себе|Уровни и значки|Регион IP",
      "Публикация|Даты|Относительное время|Длительность|Просмотры|Лайки, монеты, закладки|Подписчики и подписки",
      "Навигация|Категории|Боковая панель|Управление видео|Меню плеера|Подсказки|Уведомления|Кабинет автора|Заголовок вкладки|Реклама|Прочий текст"
    ],
    vi: [
      "Vùng dịch|Chỉ nội dung|Dịch tất cả|Đắm chìm|Tùy chỉnh|Gốc|Bản dịch|Song ngữ|Gốc → bản dịch|Nội dung|Hồ sơ|Thời gian và số liệu|Giao diện|Từ điển riêng|Lưu|Nhập hoặc dùng TXT. Mỗi dòng một mục, cách bản dịch bằng dấu cách. Từ đứng riêng được giữ nguyên.|Đã tắt bản dịch",
      "Tiêu đề trang chủ|Tên video|Mô tả|Đề xuất|Kết quả tìm kiếm|Gợi ý tìm kiếm|Bình luận|Trả lời|Bài đăng|Bài viết|Tập phim|Thẻ|Danmaku|Phụ đề",
      "Tên tác giả|Tên người dùng|@đề cập|Tiểu sử|Cấp và huy hiệu|Khu vực IP",
      "Giờ đăng|Ngày|Thời gian tương đối|Thời lượng|Lượt xem|Lượt thích, xu và lưu|Người theo dõi",
      "Điều hướng|Thể loại|Thanh bên|Nút trình phát|Menu trình phát|Chú giải|Thông báo|Khu sáng tạo|Tên thẻ|Quảng cáo|Văn bản khác"
    ],
    id: [
      "Area terjemahan|Konten saja|Terjemahkan semua|Imersi|Kustom|Asli|Terjemahan|Dua bahasa|Asli → terjemahan|Konten|Profil|Waktu dan angka|Antarmuka|Kamus saya|Simpan|Ketik atau impor TXT. Satu entri per baris. Pisahkan dengan spasi. Istilah tanpa terjemahan tetap asli.|Terjemahan mati",
      "Judul beranda|Judul video|Deskripsi|Rekomendasi|Hasil pencarian|Saran pencarian|Komentar|Balasan|Kiriman|Artikel|Episode|Tag|Danmaku|Subtitel",
      "Nama pengunggah|Nama pengguna|@sebutan|Bio|Level dan lencana|Lokasi IP",
      "Waktu unggah|Tanggal|Waktu relatif|Durasi|Penayangan|Suka, koin, simpan|Pengikut dan diikuti",
      "Navigasi|Kategori|Bilah sisi|Kontrol pemutar|Menu pemutar|Tooltip|Notifikasi|Pusat kreator|Judul tab|Iklan|Teks lain"
    ],
    ko: [
      "번역 범위|콘텐츠만|전체 번역|몰입|사용자 지정|원문|번역|이중 언어|원문 → 번역|콘텐츠|프로필|시간 및 수치|인터페이스|내 사전|저장|직접 입력과 TXT 모두 한 줄에 한 항목입니다. 공백으로 번역을 구분합니다. 원문만 쓰면 유지됩니다.|번역 꺼짐",
      "홈 동영상 제목|동영상 제목|설명|추천|검색 결과|검색 제안|댓글|답글|게시물|글|에피소드|태그|탄막|자막",
      "업로더 이름|사용자 이름|@멘션|자기소개|레벨 및 배지|IP 지역",
      "게시 시간|날짜|상대 시간|재생 시간|조회수|좋아요, 코인 및 저장|팔로워 및 팔로잉",
      "상단 탐색|카테고리|사이드바|플레이어 조작|플레이어 설정|도움말|알림|크리에이터 센터|탭 제목|광고|기타 텍스트"
    ],
    th: [
      "พื้นที่แปล|เฉพาะเนื้อหา|แปลทั้งหมด|โหมดดื่มด่ำ|กำหนดเอง|ต้นฉบับ|คำแปล|สองภาษา|ต้นฉบับ → คำแปล|เนื้อหา|โปรไฟล์|เวลาและสถิติ|หน้าจอ|พจนานุกรมของฉัน|บันทึก|พิมพ์หรือนำเข้า TXT หนึ่งรายการต่อบรรทัด คั่นคำแปลด้วยช่องว่าง คำเดี่ยวจะคงเดิม|ปิดการแปลอยู่",
      "ชื่อวิดีโอหน้าแรก|ชื่อวิดีโอ|คำอธิบาย|วิดีโอแนะนำ|ผลการค้นหา|คำค้นแนะนำ|ความคิดเห็น|คำตอบ|โพสต์|บทความ|ตอน|แท็ก|ดันมาคุ|คำบรรยาย",
      "ชื่อผู้สร้าง|ชื่อผู้ใช้|@กล่าวถึง|ประวัติ|ระดับและตรา|ตำแหน่ง IP",
      "เวลาเผยแพร่|วันที่|เวลาที่ผ่านมา|ระยะเวลา|ยอดดู|ถูกใจ เหรียญ และบันทึก|ยอดติดตาม",
      "เมนูด้านบน|หมวดหมู่|แถบด้านข้าง|ปุ่มเล่นวิดีโอ|เมนูเล่นวิดีโอ|คำแนะนำ|การแจ้งเตือน|ศูนย์ผู้สร้าง|ชื่อแท็บ|โฆษณา|ข้อความอื่น"
    ],
    pt: [
      "Áreas de tradução|Só conteúdo|Traduzir tudo|Imersão|Personalizado|Original|Tradução|Bilíngue|Original → tradução|Conteúdo|Perfis|Tempo e dados|Interface|Meu dicionário|Salvar|Digite ou importe TXT. Uma entrada por linha. Separe a tradução com um espaço. Termos isolados não mudam.|Tradução desativada",
      "Títulos da página inicial|Título do vídeo|Descrição|Recomendações|Resultados de busca|Sugestões de busca|Comentários|Respostas|Publicações|Artigos|Episódios|Tags|Danmaku|Legendas",
      "Criadores|Nomes de usuário|@menções|Biografias|Níveis e selos|Região do IP",
      "Hora de publicação|Datas|Tempo relativo|Duração|Visualizações|Curtidas, moedas e salvos|Seguidores e seguindo",
      "Navegação|Categorias|Barra lateral|Controles de vídeo|Menus de vídeo|Dicas|Notificações|Área do criador|Título da aba|Anúncios|Outros textos"
    ],
    es: [
      "Áreas de traducción|Solo contenido|Traducir todo|Inmersión|Personalizado|Original|Traducción|Bilingüe|Original → traducción|Contenido|Perfiles|Tiempo y cifras|Interfaz|Mi diccionario|Guardar|Escribe o importa TXT. Una entrada por línea. Separa la traducción con un espacio. Un término solo se conserva.|Traducción desactivada",
      "Títulos de inicio|Título del vídeo|Descripción|Recomendaciones|Resultados|Sugerencias de búsqueda|Comentarios|Respuestas|Publicaciones|Artículos|Episodios|Etiquetas|Danmaku|Subtítulos",
      "Autores|Nombres de usuario|@menciones|Biografías|Niveles e insignias|Región de IP",
      "Hora de publicación|Fechas|Tiempo relativo|Duración|Vistas|Me gusta, monedas y guardados|Seguidores y seguidos",
      "Navegación|Categorías|Barra lateral|Controles de vídeo|Menús de vídeo|Ayudas|Notificaciones|Centro de creadores|Título de pestaña|Anuncios|Otros textos"
    ]
  };
  const R = window.BTE.Regions;
  const ids = ["title", ...R.presets, "custom", ...R.modes.slice(0,4), ...Object.keys(R.groups).slice(0,4).map(k=>"group_"+k), "dictionary", "save", "help", "disabled", ...R.keys.filter(k=>!["inputPreview","collectionTitle","danmakuHeader"].includes(k))];
  R.labels = Object.fromEntries(Object.entries(labels).map(([lang, rows]) => {
    const values = rows.join("|").split("|");
    if (values.length !== ids.length) throw new Error("Region labels: "+lang);
    const names={zh:["搜索与输入","用户输入文字"],en:["Search & typing","Typed text"],fr:["Recherche et saisie","Texte saisi"],ru:["Поиск и ввод","Введённый текст"],ja:["検索と入力","入力内容"],ko:["검색 및 입력","입력한 텍스트"],es:["Búsqueda y texto","Texto escrito"],pt:["Pesquisa e texto","Texto digitado"],id:["Cari dan ketik","Teks masukan"],th:["การค้นหา","ข้อความที่พิมพ์"],vi:["Tìm kiếm","Văn bản đã nhập"]}[lang];
    const compare={"zh": "译文 · 悬停看原文", "en": "Hover for original", "fr": "Traduction → original", "ja": "訳文・ホバーで原文", "ru": "Перевод → оригинал", "vi": "Bản dịch → gốc", "id": "Terjemahan → asli", "ko": "번역 → 원문", "th": "คำแปล → ต้นฉบับ", "pt": "Tradução → original", "es": "Traducción → original"}[lang];
    const [collectionTitle,danmakuHeader]={
      zh:["合集名称","弹幕列表标题"],en:["Collection titles","Danmaku list heading"],
      ja:["シリーズ名","弾幕リスト見出し"],ko:["모음 제목","탄막 목록 제목"],
      fr:["Titres des collections","Titre de la liste de danmaku"],ru:["Названия подборок","Заголовок списка данмаку"],
      es:["Títulos de colecciones","Título de lista de danmaku"],pt:["Títulos de coleções","Título da lista de danmaku"],
      vi:["Tên bộ sưu tập","Tiêu đề danh sách bình luận chạy"],id:["Judul koleksi","Judul daftar danmaku"],
      th:["ชื่อคอลเลกชัน","หัวข้อรายการดันมาคุ"]
    }[lang];
    return [lang,{compare,collectionTitle,danmakuHeader,...Object.fromEntries(ids.map((id,i) => [id,values[i]])),group_searchTools:names[0],inputPreview:names[1]}];
  }));
})();
