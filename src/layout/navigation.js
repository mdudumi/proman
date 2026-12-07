// Every page of the app, in the groups the sidebar shows them in. The navbar takes the open
// page's title from here too, so a new page is added in this one place (and its route in App.jsx).
// `icon` names an icon in icons.jsx; `end` makes "/" active only on the Paneli itself.
export const NAV_GROUPS = [
  {
    items: [{ to: "/", label: "Paneli", icon: "paneli", end: true }]
  },
  {
    label: "Regjistrimet",
    items: [
      { to: "/regjistrimet", label: "Forma Hyrëse", icon: "regjistrimet" },
      { to: "/vitet", label: "Sipas Viteve", icon: "vitet" },
      { to: "/produktet", label: "Produktet", icon: "produktet" }
    ]
  },
  {
    label: "Raportet",
    items: [
      { to: "/raportet/bilanci", label: "Bilanci", icon: "bilanci" },
      { to: "/raportet/faturat", label: "Faturat ditore", icon: "faturat" },
      { to: "/raportet/gjendja", label: "Gjendja / Mbyllja", icon: "gjendja" },
      { to: "/raportet/llogarite", label: "Llogaritë", icon: "llogarite" }
    ]
  },
  {
    label: "Administrimi",
    items: [{ to: "/admin/kategoria", label: "Organizim", icon: "organizim" }]
  }
];

const PAGES = NAV_GROUPS.flatMap(group => group.items);

// "/vitet" -> "Sipas Viteve"
export const pageTitle = pathname => PAGES.find(page => page.to === pathname)?.label ?? "";
