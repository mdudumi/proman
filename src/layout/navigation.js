// Every page of the app, in the groups the sidebar shows them in. The navbar takes the open
// page's title from here too, so a new page is added in this one place (and its route in App.jsx).
// `icon` names an icon in icons.jsx; `end` makes "/" active only on the Paneli itself; `owner`
// shows a page only to the owner (proman_users.pronari), and its route is wrapped in OwnerOnly.
export const NAV_GROUPS = [
  {
    items: [{ to: "/", label: "Paneli", icon: "paneli", end: true }]
  },
  {
    label: "Regjistrimet",
    items: [
      { to: "/regjistrimet", label: "Forma Hyrëse", icon: "regjistrimet" },
      { to: "/vitet", label: "Sipas Viteve", icon: "vitet" },
      { to: "/produktet", label: "Produktet", icon: "produktet" },
      { to: "/bleresit", label: "Blerësit/Shitësit", icon: "bleresit" }
    ]
  },
  {
    label: "Raportet",
    items: [
      { to: "/raportet/bilanci", label: "Bilanci", icon: "bilanci" },
      { to: "/raportet/faturat", label: "Faturat ditore", icon: "faturat" },
      { to: "/raportet/gjendja", label: "Gjendja / Mbyllja", icon: "gjendja" }
    ]
  },
  {
    label: "Personale",
    items: [{ to: "/per-te-dhene", label: "Lekët që kam për të dhënë", icon: "perTeDhene", owner: true }]
  },
  {
    label: "Administrimi",
    items: [{ to: "/admin/kategoria", label: "Organizim", icon: "organizim" }]
  }
];

const PAGES = NAV_GROUPS.flatMap(group => group.items);

// The groups the sidebar shows a user: the owner's pages only to the owner, and no empty group.
export const navGroupsFor = isOwner =>
  NAV_GROUPS.map(group => ({ ...group, items: group.items.filter(item => isOwner || !item.owner) })).filter(
    group => group.items.length > 0
  );

// "/vitet" -> "Sipas Viteve"
export const pageTitle = pathname => PAGES.find(page => page.to === pathname)?.label ?? "";
