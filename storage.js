/**
 * Strat de date al dashboard-ului.
 *
 * Deocamdată datele sunt păstrate în localStorage (în browser).
 * Când adăugăm backend-ul, înlocuim doar funcțiile de aici cu apeluri
 * către API (fetch) — restul aplicației rămâne neschimbat.
 */
const Storage = (() => {
  const KEY = "itc-dashboard-v1";

  const defaults = () => ({
    channels: ["Website", "Facebook", "LinkedIn"],
    articles: [
      {
        id: uid(),
        title: "Bun venit în Dashboard ITC",
        excerpt: "Un articol exemplu ca să vezi cum arată lista.",
        content: "Acesta este un articol demonstrativ. Îl poți edita sau șterge.",
        image: "",
        tags: ["exemplu"],
        channels: ["Website"],
        status: "draft",
        publishAt: "",
        updatedAt: new Date().toISOString(),
      },
    ],
    activity: [],
  });

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) {
      console.warn("Nu am putut citi datele salvate:", e);
    }
    return defaults();
  }

  let state = load();

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      console.warn("Nu am putut salva datele:", e);
    }
  }

  function log(text) {
    state.activity.unshift({ text, at: new Date().toISOString() });
    state.activity = state.activity.slice(0, 30);
  }

  return {
    uid,
    getArticles: () => [...state.articles],
    getArticle: (id) => state.articles.find((a) => a.id === id),
    saveArticle(article) {
      article.updatedAt = new Date().toISOString();
      const i = state.articles.findIndex((a) => a.id === article.id);
      if (i >= 0) {
        state.articles[i] = article;
        log(`Articol actualizat: „${article.title}”`);
      } else {
        article.id = uid();
        state.articles.unshift(article);
        log(`Articol creat: „${article.title}”`);
      }
      save();
      return article;
    },
    deleteArticle(id) {
      const a = state.articles.find((x) => x.id === id);
      state.articles = state.articles.filter((x) => x.id !== id);
      if (a) log(`Articol șters: „${a.title}”`);
      save();
    },
    getChannels: () => [...state.channels],
    addChannel(name) {
      if (!state.channels.includes(name)) {
        state.channels.push(name);
        log(`Canal adăugat: ${name}`);
        save();
      }
    },
    removeChannel(name) {
      state.channels = state.channels.filter((c) => c !== name);
      log(`Canal eliminat: ${name}`);
      save();
    },
    getActivity: () => [...state.activity],
    exportData: () => JSON.stringify(state, null, 2),
    importData(json) {
      const data = JSON.parse(json);
      if (!Array.isArray(data.articles) || !Array.isArray(data.channels)) {
        throw new Error("Fișier invalid");
      }
      state = { activity: [], ...data };
      log("Date importate");
      save();
    },
    reset() {
      state = defaults();
      state.articles = [];
      save();
    },
  };
})();
