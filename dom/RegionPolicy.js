(function () {
  const ROOT = window.BTE;
  // Match structural hints, never assume that any short Chinese string is a person's name.
  // Lower indices win when e.g. an author or a date sits inside a video card.
  const listText=".bpx-player-dm-list-item .danmaku-text,.bpx-player-dm-list .danmaku-item .text,.bpx-player-dm-list-item-text,.bpx-player-dm-list-item-content,.bpx-player-dm-wrap .dm-info-dm,.bui-danmaku-list-row .dm-info-dm,.bui-danmaku-list-row .dm-info-text,.danmaku-list .dm-text,.dm-info-dm,.dm-info-text,.danmaku-item .danmaku-content,[class*='danmaku-list'] [class*='item-text']";
  const operations="button,[role=button],bili-comment-action-buttons-renderer,bili-comment-header-renderer,bili-comment-box,bili-comment-replies-renderer #view-more,.reply-btn,.reply-action,.reply-operation,.reply-info .reply-like,.view-more,.reply-header,#view-more,#more,#actions,#control,.toggle-btn,.desc-info-btn,.video-desc-btn,.desc-btn";
  const adCard=".ad-report,.ad-card,.video-card-ad-small,.video-page-card-small:has(.ad-badge,.ad-tag,.ad-mark,.ad-report,a[href*='cm.bilibili.com']),.bili-video-card:has(.bili-video-card__info--ad,.ad-tag,.ad-icon),.video-page-ad,.video-card-ad,.recommend-ad,.video-page-operator-card,[data-ad-id]";
  const rules = [
    ["ads", ".ad-report,.ad-card,.bili-video-card__info--ad,.bili-video-card__info--ad-text,.video-card-ad-small,.slide-ad-exp,.bili-dyn-ads,[data-ad-id],[data-is-ad='true'],a[href*='cm.bilibili.com/']"],
    ["tips", "[role=tooltip],.bpx-player-tooltip,.bili-tooltip,.bpx-player-ctrl-tooltip,.bpx-player-toast-item,.bili-popover__popper.is-tooltip"],
    ["captions", "[role=caption],.bpx-player-subtitle-wrap,.bpx-player-subtitle-item,.bili-subtitle-x-subtitle-panel-text,.bilibili-player-video-subtitle,.subtitle-wrap,.bpx-player-subtitle-item-text,.bpx-player-subtitle-content,.bpx-player-subtitle-line"],
    ["danmaku", ".bpx-player-row-dm-wrap,.bpx-player-dm-text,.bili-danmaku-x-dm,.danmaku-item,.b-danmaku,.bili-danmaku-x-dm-wrap,.bpx-player-dm-root,.bilibili-player-video-danmaku,.bili-player-danmaku"],
    ["duration", ".bili-video-card__stats__duration,.bpx-player-ctrl-time,.bpx-player-ctrl-time-current,.bpx-player-ctrl-time-duration,.duration,.video-time,.video-duration,.stat-duration,.bili-cover-card__stats__duration"],
    ["playerMenu", ".bpx-player-setting-wrap,.bpx-player-setting-panel,.bpx-player-menu,.bpx-player-ctrl-quality-menu,.bpx-player-ctrl-playbackrate-menu,.bpx-player-ctrl-subtitle-box,[class*='bpx-player-setting-'],[class*='bpx-player-ctrl-'][class*='-menu'],.bilibili-player-video-btn-setting-panel,.bpx-player-contextmenu"],
    ["controls", ".bpx-player-container,.bpx-player-control-wrap,.bpx-player-ctrl-wrap,.bpx-player-sending-area,.bpx-player-dm-wrap,.bpx-player-video-area,.bilibili-player-video-control-wrap,.bilibili-player-video-btn,[class*='bpx-player-ctrl-'],.bpx-player-dm-input,#bilibili-player,#bilibiliPlayer,.bpx-player-primary-area,.bpx-player-sending-bar,.bilibili-player-video-sendbar,.bpx-player-video-info"],
    ["relative", ".reply-time,.root-reply-time,.sub-time,.bili-video-card__info--date,.bili-comment-time,.time-text,.bili-dyn-time,.video-pod__item .pubdate,[class*='reply-time']"],
    ["published", "time,[data-time],[class*='timestamp'],.pubdate,.publish-time,.pub-time,.video-pubdate,.pubdate-text,.video-info-detail-list .pubdate-ip,.bili-dyn-title__text .time"],
    ["date", ".date,.video-date,.pub-date,.bili-dyn-item__time,.bili-dyn-time__text,.bili-video-card__date"],
    ["location", ".reply-location,.location,.ip-location,.ip-address,.ip-text,.ip-state,.user-ip,#pub-ip,#location"],
    ["badge", ".user-level,.level-link,.fans-medal,.medal,.user-badge,.bili-avatar-badge,.bili-dyn-user-medal,bili-comment-user-medal,bili-user-medal,bili-user-level,.reply-tag,.up-icon"],
    ["signature", ".user-sign,.up-info__desc,.up-description,.h-sign,.upinfo-detail .desc,.up-info-container .up-description,.user-signature,.bili-user-profile-view__sign"],
    ["mention", ".at-user,.reply-at,.mention,.bili-rich-text__mention,.bili-dyn-rich-text-module.at,.jump-link.user,[data-type='at'],[data-type='mention'],[data-mention]"],
    ["views", ".view,.view-count,.view-text,.play-count,.video-play,.video-data .view,.stats--item-play,.bili-video-card__stats--item,.bili-cover-card__stats--item,.bili-video-card__stats,.info-stat,.bpx-player-video-info-watch"],
    ["actions", ".video-like-info,.video-coin-info,.video-fav-info,.video-share-info,.like-count,.like-num,.collect-num,.coin-count,.reply-like .like-num,.video-toolbar-left .info,.bili-dyn-action__text,.bili-video-card__info--creative-ad,.bili-video-card__info--ad,.bili-video-card__info--icon-text,.bili-video-card__info--like"],
    ["followers", ".fans-count,.follow-count,.follower-count,.fans-num,.follow-num,.n-statistics,.up-info__fans,.bili-header__user-panel-stat,.upinfo-fans"],
    ["uploader", ".up-name,.upname,.up-name__text,.up-name--text,.upname__name,.bili-video-card__info--author,.bili-video-card__info--owner,.bili-video-card__info--uploader,.bili-video-card__author,.card-box .upname,.video-page-card-small .upname,.bili-dyn-title__text,.bili-dyn-item__author,.bili-dyn-user__name,.h-name,.up-info-container .name,.up-info__name,.author-name,.video-card .up,.video-page-card-small .up,.video-owner,.staff-name,.up-card .name,.bili-user-profile-view__name"],
    ["username", "bili-comment-user-info,bili-user-profile,.user-name,.username,.user-nickname,.user-name-text,.nickname,.reply-user,.comment-user,.reply-user-name,.user-info .name,.bili-comment-user-name,#user-name,.user-face,.user-avatar"],
    ["replies", "bili-comment-replies-renderer,bili-comment-reply-renderer,bili-comment-reply,.sub-reply-item,.sub-reply-list,.sub-reply-content,.reply-item .reply-item,.reply-box .reply-item"],
    ["comments", "bili-comments,bili-comment-thread-renderer,bili-comment-renderer,#commentapp,.comment-container,.comment-list,.reply-list,.reply-content,.reply-wrap,.bb-comment,.comment-wrap,.comment-content"],
    ["suggestions", ".suggest-item,.suggestion,.suggestion-item,.search-suggest,.bili-header .histories,.search-panel,.trending-item,.search-history-item,.bili-header__search-suggest,.suggestions"],
    ["notifications", ".message-entry,.message-popover,.message-panel,.im-notify,.message-wrap,.bili-header__message,.bili-header__message-popover,.msg-box,a[href*='message.bilibili.com']"],
    ["tags", ".tag-panel,.video-tag,.video-tag-container,.tag-link,.tag-area,.tag-item,.tag-list,.bili-video-card__info--tag,.video-tags,.bili-tag"],
    ["episodes", ".video-pod__item,.video-pod__list,.video-episode-card,.multi-page .list-box,.episode-list,.ep-list,.ep-item,.episode-item,.video-section-list,.video-pod__header,.video-pod__title,.bpx-player-ending-panel"],
    ["description", "#v_desc,.video-desc-container,.desc-info,.desc-info-text,.video-desc,.video-description,.video-info-detail .desc,.video-info-desc,.intro-text"],
    ["article", ".article-holder,.article-title,.article-content,.opus-module-content,.opus-module-title,.opus-module-paragraph,.read-article-holder,.article-container article,article"],
    ["dynamic", ".bili-dyn-content,.bili-dyn-item__main,.bili-dyn-item__body,.bili-dyn-content__orig,.bili-dyn-rich-text,.bili-dyn-list,.bili-dyn-item,.bili-dyn"],
    ["video", "h1.video-title,.video-info-title,.video-title-container,.video-info-container h1,#viewbox_report h1,.media-title,.media-info-title,.bangumi-info .title"],
    ["related", ".video-page-card-small .title,.recommend-video-card .title,.rec-list .title,.recommend-list .title,.video-page-special-card-small .title,.video-page-card-small .card-pic,.video-page-card-small .pic,.recommend-list-v1 .title,.bpx-player-ending-related-item-title"],
    ["categories", ".channel-link,.channel-link__right,.channel-entry-more,.channel-items__left,.bili-header__channel,.bili-header__channel-menu,.bili-header__channel-panel,.channel-entry,.channel-items,.channel-icons,.channel-link__right,.bili-header-channel,.channel-container,.channel-item"],
    ["navigation", ".bili-header__bar,.bili-header,.international-header,.mini-header,.left-entry,.right-entry,.bili-header-m,.bili-header__banner,.header-entry,.bili-header__nav,nav"],
    ["sidebar", ".sidebar,.bili-sidebar,.side-bar,.left-sidebar,.side-toolbar,.right-bottom-btn,.fixed-sidenav,.float-nav,.bili-feed4-layout .palette-button-wrap,aside"],
  ];
  const titleSelector = ".bili-video-card__info--tit,.bili-video-card__info--title,.bili-video-card__image,.bili-cover-card__title,.bili-cover-card__img,.video-card-common .title,.video-card .title,.feed-card .title,.video-item .title,.video-card-reco .title,.video-title,.live-card .title,.floor-card .title,.v-card .title,.bili-video-card h3,.video-list-item .title,.video-card .pic,.search-page .title,.bili-video-card__wrap .title,a[href*='/video/BV'],a[href*='/video/av'],a[href*='/bangumi/play/']";
  const profile = "a[href*='space.bilibili.com/']";
  const combined = rules.map(r => r[1]).concat(titleSelector, profile, "h1").join(",");
  const ranks = new Map(rules.map(([key], i) => [key, i]));
  const timeKeys = new Set(["date","relative","duration","published"]);
  function videoCategory() {
    if (location.hostname === "search.bilibili.com" || /^\/search/.test(location.pathname)) return "search";
    return /^\/(video|bangumi\/play|list|medialist\/play)\//.test(location.pathname) ? "related" : "home";
  }
  function classify(el, base) {
    if(["username","comments","replies"].includes(base) && el.matches("#user-name,.user-name,.username,.nickname,.user-name-text,bili-comment-user-info"))return "username";
    if(base==="ads" || el.matches(adCard)) return "ads";
    if(el.matches(".channel-panel,.channel-panel__column,.channel-panel__item,.channel-panel__item-name,.channel-popover,.channel-more-popover,.channel-more-panel,.channel-items__more,.channel-entry-more__popover,.channel-link__popover,.channel-popover-content,.channel-link__more,.channel-panel__content,.bili-header-channel-panel,.bili-header__channel-panel,.bili-header-channel-menu,.channel-popover-item,.channel-panel a,.bili-header a[href*='/v/'],.v-popover-content a[href*='/v/'],.v-popover-content a[href*='/c/']"))return "categories";
    if(el.matches(".bpx-player-ctrl-quality-menu,.bpx-player-ctrl-quality-menu-item,.bpx-player-ctrl-quality-menu-item-text,.bpx-player-ctrl-subtitle-box,.bpx-player-ctrl-subtitle-setting,.bpx-player-ctrl-subtitle-menu,.bpx-player-ctrl-subtitle-language,.bpx-player-ctrl-subtitle-panel,.bpx-player-ctrl-quality-box,.bpx-player-ctrl-quality-result,.bpx-player-ctrl-setting-box,.bpx-player-setting-panel,.bpx-player-setting-wrap,.bpx-player-ctrl-quality .bui-select-list,.bili-subtitle-x-subtitle-setting,.bili-subtitle-x-subtitle-control,[class*='bpx-player-ctrl-subtitle-'],[class*='bpx-player-ctrl-quality-'],[class*='bili-subtitle-x-setting'],[class*='bili-subtitle-x-subtitle-setting']"))return "playerMenu";
    if(base==="playerMenu" && !el.matches("[role=caption],.bpx-player-subtitle-wrap,.bili-subtitle-x-subtitle-panel-text"))return "playerMenu";
    if(el.matches(".bili-dyn-up-list__item__name,.bili-dyn-up-list__item__uname,.bili-dyn-up-list__item__title,.bili-dyn-up-list__item .name,.bili-dyn-up-list__item .uname,.bili-dyn-up-list__item .up-name,.bili-dyn-up-list__item .user-name,.bili-dyn-up-list__item .username,.bili-dyn-up-list__item-name,.bili-dyn-up-list__item,.bili-dyn-up-list__item__face,.bili-dyn-up-list .bili-avatar-text,.bili-dyn-up-list a[href*='space.bilibili.com'],.bili-dyn-up-list__item__content"))return "uploader";
    if(el.matches(listText)) return "danmaku";
    if(el.matches(".video-pod__title,.video-pod__header .header-title,.video-pod__header .title,.video-pod__header .title-txt,.video-pod__header .header-title-text,.video-pod__header .pod-title,.video-sections-head_first-line .first-line-title,.video-sections-head .series-name,.base-video-sections-head .first-line-title,.collection-title,.season-title"))return "collectionTitle";
    if(el.matches(".bpx-player-dm-wrap .bui-collapse-header .bui-collapse-header-title,.bpx-player-dm-list-title,.danmaku-list-title,.bpx-player-dm-wrap .dm-list-title"))return "danmakuHeader";
    if(el.matches(".suggest-item,.suggestion-item,.search-suggest,.suggestions,.bili-header__search-suggest,.suggest-list,.suggest-item-wrap,.trending-item"))return "suggestions";
    if(["comments","replies","description"].includes(base) && el.matches(operations))return "other";
    if(base==="controls" && el.matches(".bpx-player-ending-related-item-title,.bpx-player-ending-related-item,.recommend-video-card .title"))return "related";
    if(base==="controls" && el.matches(".bpx-player-video-info-watch,.view-count,.video-view"))return "views";
    if(base==="controls" && el.matches(".video-pod__item,.episode-item,.bpx-player-ending-panel .ep-item"))return "episodes";
    if(!el.matches(combined))return base;
    let key;
    const limit = ranks.get(base) ?? rules.length;
    for (let i=0; i<limit; i++) {
      if (el.matches(rules[i][1])) { key=rules[i][0]; break; }
    }
    if (el.matches(profile)) {
      const mention = (el.textContent || "").trim().startsWith("@");
      if (mention) return "mention";
      if (!key && limit > ranks.get("username")) {
        key = ["comments","replies"].includes(base) ? "username" : "uploader";
      }
    }
    if (key) return key;
    if ((base === "comments" || base === "replies") &&
        el.matches("button,[role=button],bili-comment-action-buttons-renderer,bili-comment-header-renderer,bili-comment-box,.reply-btn,.reply-action,.reply-operation,.reply-info .reply-like,.view-more,.reply-header")) return "other";
    if (limit > ranks.get("related")) {
      if (el.matches(titleSelector)) return videoCategory();
      if (el.matches("h1") && videoCategory() === "related") return "video";
    }
    return base;
  }
  function fallback() {
    if (location.hostname === "member.bilibili.com") return "creatorPages";
    if (location.hostname === "message.bilibili.com") return "notifications";
    return "other";
  }
  // Restrict generic card classes to catalog routes. Player pages share some names.
  function catalogRegion(el) {
    if (typeof location === "undefined" || !el?.matches) return;
    if (location.hostname === "love.bilibili.com") {
      if (el.matches(".title")) return el.closest(".card-c") ? "home" : "categories";
      if (el.matches(".sub-title") && el.closest(".card-c")) return "uploader";
      if (el.matches(".gather-card-title,.view-more-btn,.charity-button,.count-ren") ||
          el.closest(".number-show")) return "categories";
      if (el.closest(".carousel-item,.bulletin-board a")) return "article";
      return;
    }
    if (!/^\/(movie|tv|documentary|variety|guochuang|anime|cinema)(?:\/index(?:\.html)?)?\/?$/.test(location.pathname)) return;
    if (el.matches(".sub-m,.filter-item,.filter-name,.filter-title") ||
        el.closest(".header-c,.sort-item,.pagelistbox,.bangumi-index-crumb,[class*='_index-v4-pill_'],[class*='_section-heading_']")) return "categories";
    if (el.matches(".shadow") && el.closest(".bangumi-item")) return "views";
    if (el.matches(".pub-info")) return "episodes";
    if (el.closest(".desc,.media-desc,.bili-video-card__info--desc,[class*='_card-subtitle_']")) return "description";
    if (el.matches(".bangumi-title,[class*='_card-title_']") ||
        (el.matches(".title") && el.closest("a,.side-item,.promotion-c,.hover-c"))) return "home";
  }
  function refine(key, text, attr, el) {
    const s = String(text || "").trim();
    if (["other","home","navigation","sidebar","categories","related","description","video","tags","tips","article"].includes(key)) {
      const catalog = catalogRegion(el);
      if (catalog) return catalog;
    }
    if(key==="uploader" && /^(全部|全部动态|最近更新|正在直播)$/.test(s) && el?.closest(".bili-dyn-up-list,.bili-dyn-up-list__item"))return "navigation";
    if(/^(?:弹幕列表|彈幕列表)(?:\s*[（(]\d+[)）])?$/.test(s) &&
      !["comments","replies","danmaku","video","home","related","description","article"].includes(key))return "danmakuHeader";
    if(["comments","replies"].includes(key) && !el?.closest(".reply-content,.sub-reply-content,.comment-content,bili-rich-text,#contents") && /^(?:回复|点击查看|查看回复|展开更多回复|查看更多回复|收起回复|最热|最新|共\s*\d+\s*条回复[，, ]*(?:点击查看)?)$/.test(s)) return "other";
    if(key==="description" && /^(展开更多|收起|展开|显示更多)$/.test(s))return "other";
    if (key === "ads" || key === "captions" || key === "danmaku") return key;
    if (["username","mention","uploader"].includes(key) && !/^[·•・]/.test(s)) return key;
    if (/^@[\p{L}\p{N}_\-·.]+$/u.test(s)) return "mention";
    if (attr === "title" && ["other","navigation","sidebar"].includes(key)) return "tips";
    if (/^(?:IP\s*属地|IP地址)\s*[:：]/i.test(s)) return "location";
    if (/^[·•・\s]*(?:刚刚|刚才|昨天|前天|今天|\d+\s*(?:秒钟?|分钟|个?小时|天|周|个?星期|个月|年)前)(?:\s*\d{1,2}:\d\d)?$/.test(s)) return "relative";
    if (/^[·•・\s]*(?:\d{4}[-/.年])?\d{1,2}[-/月]\d{1,2}日?(?:\s+\d\d?:\d\d(?::\d\d)?)?$/.test(s)) return /:/.test(s) ? "published" : "date";
    if (/^\d{1,3}:\d\d(?::\d\d)?(?:\s*\/\s*\d{1,3}:\d\d(?::\d\d)?)?$/.test(s)) return key === "published" ? key : "duration";
    if (["controls","playerMenu","tips","mention","username","uploader"].includes(key)) return key;
    if (/^(?:粉丝|关注)\s*[\d.]+[万亿]?|^[\d.]+[万亿]?\s*(?:粉丝|关注)$/.test(s)) return "followers";
    if (/^[\d.]+[万亿]?\s*(?:点赞|人点赞|收藏|投币|转发|个赞)$/.test(s)) return "actions";
    if (/^[\d.]+[万亿]?\s*(?:播放|次播放|观看|人观看|人在看|弹幕)$/.test(s)) return "views";
    return key;
  }
  ROOT.RegionPolicy = { listText, classify, fallback, refine, timeKeys };
})();
