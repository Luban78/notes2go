/* ==========================================
   LUBANOTE – KALENDÁŘ / PLÁN
   ========================================== */

const calendarScreen =
  document.getElementById("calendarScreen");

const calendarGrid =
  document.getElementById("calendarGrid");

const calendarMonthTitle =
  document.getElementById("calendarMonthTitle");

const calendarSelectedDate =
  document.getElementById("calendarSelectedDate");

const calendarSelectedDateText =
  document.getElementById("calendarSelectedDateText");

const calendarDayItems =
  document.getElementById("calendarDayItems");

const calendarPrevMonth =
  document.getElementById("calendarPrevMonth");

const calendarNextMonth =
  document.getElementById("calendarNextMonth");


const calendarSelectedDateButton =
  document.getElementById("calendarSelectedDate");

const dayDetailScreen =
  document.getElementById("dayDetailScreen");

const dayDetailTitle =
  document.getElementById("dayDetailTitle");

const dayDetailItems =
  document.getElementById("dayDetailItems");

const dayDetailBackButton =
  document.getElementById("dayDetailBackButton");

const plannerAddTaskButton =
  document.getElementById(
    "plannerAddTaskButton"
  );

const dayDetailAddTaskButton =
  document.getElementById(
    "dayDetailAddTaskButton"
  );

const recurringOverviewButton =
  document.getElementById(
    "recurringOverviewButton"
  );

const recurringOverviewScreen =
  document.getElementById(
    "recurringOverviewScreen"
  );

const recurringOverviewBackButton =
  document.getElementById(
    "recurringOverviewBackButton"
  );

const recurringOverviewItems =
  document.getElementById(
    "recurringOverviewItems"
  );
  
 const calendarWeekNumber =
  document.getElementById(
    "calendarWeekNumber"
  ); 
  

function ziskejCisloTydne(datum) {
  /*
   * ISO 8601 týden počítáme v UTC.
   *
   * Původní výpočet používal lokální půlnoc. Mezi 1. lednem
   * a letním časem je ale rozdíl v UTC offsetu o jednu hodinu.
   * Odečtení dvou lokálních Date proto mohlo dát o zlomek dne méně
   * a Math.floor() posunul pondělí na předchozí týden.
   *
   * Příklad: pondělí 31. 8. 2026 je správně ISO týden 36.
   */
  const kopie =
    new Date(
      Date.UTC(
        datum.getFullYear(),
        datum.getMonth(),
        datum.getDate()
      )
    );

  const den =
    kopie.getUTCDay() || 7;

  kopie.setUTCDate(
    kopie.getUTCDate() + 4 - den
  );

  const zacatekRoku =
    new Date(
      Date.UTC(
        kopie.getUTCFullYear(),
        0,
        1
      )
    );

  const rozdilDni =
    Math.floor(
      (kopie - zacatekRoku) /
      86400000
    );

  return Math.ceil(
    (rozdilDni + 1) / 7
  );
}


function datumProInput(datum) {
  return [
    datum.getFullYear(),
    String(datum.getMonth() + 1).padStart(2, "0"),
    String(datum.getDate()).padStart(2, "0")
  ].join("-");
}


function otevriNovyUkolProVybranyDen() {
  const tlacitkoPridat =
    document.getElementById("addTaskButton");

  if (!tlacitkoPridat) {
    return;
  }

  /*
   * Použijeme stejný editor jako tlačítko + v Poznámkách,
   * ale Planner mu hned předvyplní vybraný den a zapne termín.
   * Díky tomu se uložená poznámka okamžitě stane úkolem v Plánu.
   */
  tlacitkoPridat.click();

  if (typeof modalDate !== "undefined") {
    modalDate.value =
      datumProInput(calendarSelectedDay);
  }

  if (typeof plannedEnabled !== "undefined") {
    plannedEnabled = true;
  }

  const vychoziPripominka =
    window.LubaNotePlannerPreferences
      ?.ziskejVychoziPripominku?.() === true;

  if (typeof reminderEnabled !== "undefined") {
    reminderEnabled = vychoziPripominka;
  }

  if (typeof updateReminderButton === "function") {
    updateReminderButton(vychoziPripominka);
  }

  if (
    vychoziPripominka &&
    typeof requestNotificationPermission === "function"
  ) {
    void requestNotificationPermission();
  }

  if (
    typeof aktualizujPopiskyDataCasu ===
    "function"
  ) {
    aktualizujPopiskyDataCasu();
  }

  if (typeof updateModalWeekday === "function") {
    updateModalWeekday();
  }

  /* Předvyplněný den a zapnutý termín jsou výchozí stav,
     ne uživatelská změna – Back tedy bez další editace neotravuje
     dialogem Uložit / Neukládat. */
  if (
    typeof vytvorOtiskEditoru === "function" &&
    typeof puvodniOtiskEditoru !== "undefined"
  ) {
    puvodniOtiskEditoru =
      vytvorOtiskEditoru();
  }
}


plannerAddTaskButton?.addEventListener(
  "click",
  otevriNovyUkolProVybranyDen
);

dayDetailAddTaskButton?.addEventListener(
  "click",
  otevriNovyUkolProVybranyDen
);


recurringOverviewButton?.addEventListener(
  "click",
  () => {
    renderRecurringOverview();

    const remindersScreen =
      document.getElementById(
        "remindersScreen"
      );

    calendarScreen.hidden = true;
    dayDetailScreen.hidden = true;

    if (remindersScreen) {
      remindersScreen.hidden = true;
    }

    recurringOverviewScreen.hidden = false;
  }
);

recurringOverviewBackButton?.addEventListener(
  "click",
  () => {
    const remindersScreen =
      document.getElementById(
        "remindersScreen"
      );

    recurringOverviewScreen.hidden = true;

    if (remindersScreen) {
      remindersScreen.hidden = false;
    }

    if (
      typeof renderRemindersScreen ===
      "function"
    ) {
      renderRemindersScreen();
    }
  }
);  


calendarSelectedDateButton?.addEventListener(
  "click",
  () => {
    if (!dayDetailScreen) {
      return;
    }

    calendarScreen.hidden = true;
    dayDetailScreen.hidden = false;

    renderCalendar();
    if (dayDetailItems) dayDetailItems.scrollTop = 0;
  }
);


dayDetailBackButton?.addEventListener(
  "click",
  () => {
    dayDetailScreen.hidden = true;
    calendarScreen.hidden = false;
    renderCalendar();
  }
);

// GC6: local calendar-day arithmetic (not 24h milliseconds across DST).
function posunDetailDneGC6(krok) {
  if (!dayDetailScreen || dayDetailScreen.hidden || ![-1,1].includes(krok)) return;
  const den = calendarSelectedDay;
  calendarSelectedDay = new Date(den.getFullYear(), den.getMonth(), den.getDate() + krok);
  calendarCurrentDate = new Date(calendarSelectedDay.getFullYear(), calendarSelectedDay.getMonth(), 1);
  renderCalendar();
  if (dayDetailItems) dayDetailItems.scrollTop = 0;
}
document.getElementById("dayDetailPrevDay")?.addEventListener("click", () => posunDetailDneGC6(-1));
document.getElementById("dayDetailNextDay")?.addEventListener("click", () => posunDetailDneGC6(1));

let calendarCurrentDate = new Date();
let calendarSelectedDay = new Date();

/* ==========================================
   RYCHLÝ VÝBĚR MĚSÍCE – vertikální „kolečko“
   ========================================== */

const RYCHLY_VYBER_MESICE_AKTIVNI = false;

let calendarMonthPicker = null;
let calendarMonthPickerDate = null;
let calendarMonthPickerPointer = null;
let calendarMonthPickerBlokovatKlikDo = 0;

function posunMesicVyberu(krok) {
  if (!calendarMonthPickerDate) {
    return;
  }

  calendarMonthPickerDate = new Date(
    calendarMonthPickerDate.getFullYear(),
    calendarMonthPickerDate.getMonth() + krok,
    1
  );

  renderCalendarMonthPicker();
}

function formatCalendarMonthButton(date) {
  return date.toLocaleDateString(
    window.LubaNoteI18n?.ziskejLocale?.() || "cs-CZ",
    {
      month: "long",
      year: "numeric"
    }
  );
}

function renderCalendarMonthPicker() {
  if (!calendarMonthPicker || !calendarMonthPickerDate) {
    return;
  }

  const predchozi = new Date(
    calendarMonthPickerDate.getFullYear(),
    calendarMonthPickerDate.getMonth() - 1,
    1
  );

  const nasledujici = new Date(
    calendarMonthPickerDate.getFullYear(),
    calendarMonthPickerDate.getMonth() + 1,
    1
  );

  calendarMonthPicker.querySelector("[data-month-picker='prev']").textContent =
    formatCalendarMonthButton(predchozi);

  calendarMonthPicker.querySelector("[data-month-picker='current']").textContent =
    formatCalendarMonthButton(calendarMonthPickerDate);

  calendarMonthPicker.querySelector("[data-month-picker='next']").textContent =
    formatCalendarMonthButton(nasledujici);
}

function zavriCalendarMonthPicker() {
  if (!calendarMonthPicker) {
    return;
  }

  calendarMonthPicker.hidden = true;
  calendarMonthPickerPointer = null;
  calendarMonthPickerDate = null;
  calendarMonthTitle?.classList.remove("calendarMonthTitleActive");
  calendarMonthTitle?.closest(".calendarHeader")
    ?.classList.remove("calendarMonthPickerOpen");
}

function potvrditCalendarMonthPicker() {
  if (!calendarMonthPickerDate) {
    return;
  }

  calendarCurrentDate.setFullYear(
    calendarMonthPickerDate.getFullYear(),
    calendarMonthPickerDate.getMonth(),
    1
  );

  zavriCalendarMonthPicker();
  renderCalendar();
}

function vytvorCalendarMonthPicker() {
  if (calendarMonthPicker?.isConnected) {
    return calendarMonthPicker;
  }

  const header = calendarMonthTitle?.closest(".calendarHeader");

  if (!header) {
    return null;
  }

  const picker = document.createElement("div");
  picker.id = "calendarMonthPicker";
  picker.className = "calendarMonthPicker";
  picker.hidden = true;
  picker.setAttribute("aria-label", "Rychlý výběr měsíce");

  picker.innerHTML = `
    <button type="button" class="calendarMonthPickerSide" data-month-picker="prev"></button>
    <button type="button" class="calendarMonthPickerCurrent" data-month-picker="current" aria-label="Potvrdit vybraný měsíc"></button>
    <button type="button" class="calendarMonthPickerSide" data-month-picker="next"></button>
  `;

  header.append(picker);
  calendarMonthPicker = picker;

  picker.querySelector("[data-month-picker='prev']")
    ?.addEventListener("click", (event) => {
      event.stopPropagation();
      if (Date.now() < calendarMonthPickerBlokovatKlikDo) return;
      posunMesicVyberu(-1);
    });

  picker.querySelector("[data-month-picker='next']")
    ?.addEventListener("click", (event) => {
      event.stopPropagation();
      if (Date.now() < calendarMonthPickerBlokovatKlikDo) return;
      posunMesicVyberu(1);
    });

  picker.querySelector("[data-month-picker='current']")
    ?.addEventListener("click", (event) => {
      event.stopPropagation();
      if (Date.now() < calendarMonthPickerBlokovatKlikDo) return;
      potvrditCalendarMonthPicker();
    });

  picker.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) {
      return;
    }

    calendarMonthPickerPointer = {
      id: event.pointerId,
      posledniY: event.clientY,
      posunuto: false
    };

    picker.setPointerCapture?.(event.pointerId);
  });

  picker.addEventListener("pointermove", (event) => {
    const stav = calendarMonthPickerPointer;

    if (!stav || stav.id !== event.pointerId) {
      return;
    }

    let rozdil = event.clientY - stav.posledniY;
    const PRAH = 34;

    while (Math.abs(rozdil) >= PRAH) {
      /* Prst nahoru = další měsíc, prst dolů = předchozí. */
      const krok = rozdil < 0 ? 1 : -1;
      posunMesicVyberu(krok);
      stav.posunuto = true;
      stav.posledniY += rozdil < 0 ? -PRAH : PRAH;
      rozdil = event.clientY - stav.posledniY;
      calendarMonthPickerBlokovatKlikDo = Date.now() + 80;
    }

    if (stav.posunuto) {
      event.preventDefault();
    }
  }, { passive: false });

  const ukonciPointer = (event) => {
    if (calendarMonthPickerPointer?.id !== event.pointerId) {
      return;
    }

    if (calendarMonthPickerPointer.posunuto) {
      calendarMonthPickerBlokovatKlikDo = Date.now() + 80;
    }

    calendarMonthPickerPointer = null;
  };

  picker.addEventListener("pointerup", ukonciPointer);
  picker.addEventListener("pointercancel", ukonciPointer);

  picker.addEventListener("wheel", (event) => {
    if (Math.abs(event.deltaY) < 2) {
      return;
    }

    event.preventDefault();
    posunMesicVyberu(event.deltaY > 0 ? 1 : -1);
  }, { passive: false });

  return picker;
}

function otevriCalendarMonthPicker() {
  const picker = vytvorCalendarMonthPicker();

  if (!picker) {
    return;
  }

  calendarMonthPickerDate = new Date(
    calendarCurrentDate.getFullYear(),
    calendarCurrentDate.getMonth(),
    1
  );

  calendarMonthTitle?.classList.add("calendarMonthTitleActive");
  calendarMonthTitle?.closest(".calendarHeader")
    ?.classList.add("calendarMonthPickerOpen");

  picker.hidden = false;
  renderCalendarMonthPicker();
}

if (calendarMonthTitle) {
  calendarMonthTitle.dataset.monthPickerEnabled = String(
    RYCHLY_VYBER_MESICE_AKTIVNI
  );

  if (RYCHLY_VYBER_MESICE_AKTIVNI) {
    calendarMonthTitle.setAttribute("role", "button");
    calendarMonthTitle.setAttribute("tabindex", "0");
    calendarMonthTitle.setAttribute(
      "aria-label",
      window.LubaNoteI18n?.t?.("calendar.chooseMonth", "Vybrat měsíc") || "Vybrat měsíc"
    );
  } else {
    calendarMonthTitle.removeAttribute("role");
    calendarMonthTitle.removeAttribute("tabindex");
    calendarMonthTitle.removeAttribute("aria-label");
  }
}

calendarMonthTitle?.addEventListener("click", (event) => {
  if (!RYCHLY_VYBER_MESICE_AKTIVNI) {
    return;
  }

  event.stopPropagation();

  if (calendarMonthPicker && !calendarMonthPicker.hidden) {
    zavriCalendarMonthPicker();
    return;
  }

  otevriCalendarMonthPicker();
});

calendarMonthTitle?.addEventListener("keydown", (event) => {
  if (!RYCHLY_VYBER_MESICE_AKTIVNI) {
    return;
  }

  if (event.key !== "Enter" && event.key !== " ") {
    return;
  }

  event.preventDefault();
  otevriCalendarMonthPicker();
});

document.addEventListener("pointerdown", (event) => {
  if (!calendarMonthPicker || calendarMonthPicker.hidden) {
    return;
  }

  if (
    calendarMonthPicker.contains(event.target) ||
    calendarMonthTitle?.contains(event.target)
  ) {
    return;
  }

  zavriCalendarMonthPicker();
}, true);


function formatCalendarDate(date) {
  const locale =
    window.LubaNoteI18n?.ziskejLocale?.() || "cs-CZ";

  const weekday = date.toLocaleDateString(
    locale,
    { weekday: "long" }
  );

  const normalizedWeekday = weekday
    ? weekday.charAt(0).toUpperCase() + weekday.slice(1)
    : "";

  return `${normalizedWeekday} ${date.getDate()}. ${date.getMonth() + 1}. ${date.getFullYear()}`;
}



function loadCalendarItems() {
  const notes = loadTask();
  const validNoteIds = new Set(
    notes
      .filter((note) => note?.id)
      .map((note) => note.id)
  );

  /* Samostatné Planner položky zůstávají pro označený text a TODO. */
  const items = loadPlannedItems().filter(
    (item) =>
      item?.sourceNoteId &&
      validNoteIds.has(item.sourceNoteId)
  );

  notes.forEach((note) => {
    if (
      !note?.id ||
      note.isSecret === true ||
      note.completed === true ||
      !note.date
    ) {
      return;
    }

    /* Celá opakovaná poznámka je sama úkolem.
       Nevytváříme pro ni druhou Planner položku. */
    if (note.repeat?.enabled === true) {
      items.push({
        id: `repeat-note-${note.id}`,
        sourceNoteId: note.id,
        text: note.title || "Bez názvu",
        plannedAt: note.date,
        completed: false,
        sourceType: "recurring-note",
        repeat: note.repeat,
        reminder: note.reminder === true
      });

      return;
    }

    if (
      note.planned === true ||
      note.reminder === true
    ) {
      items.push({
        id: `planned-note-${note.id}`,
        sourceNoteId: note.id,
        text: note.title || "Bez názvu",
        plannedAt: note.date,
        completed: false,
        sourceType:
          note.reminder === true
            ? "reminder"
            : "planned-note",
        reminder: note.reminder === true
      });
    }
  });

  return items;
}


function jePolozkaProDatum(item, dateKey) {
  if (
    item?.sourceType === "recurring-note" &&
    item.repeat?.enabled === true
  ) {
    return window.LubaNoteRecurring
      ?.jeDatumVOpakovani?.(
        dateKey,
        item.repeat
      ) === true;
  }

  return item?.plannedAt?.startsWith(dateKey) === true;
}



function renderCalendar() {
  calendarGrid.innerHTML = "";

  const year =
    calendarCurrentDate.getFullYear();

  const month =
    calendarCurrentDate.getMonth();

  const firstDay =
    new Date(year, month, 1);

  const lastDay =
    new Date(year, month + 1, 0);

  calendarMonthTitle.textContent =
    firstDay.toLocaleDateString(
      window.LubaNoteI18n?.ziskejLocale?.() || "cs-CZ",
      {
        month: "long",
        year: "numeric"
      }
    );

  let startOffset =
    firstDay.getDay() - 1;

  if (startOffset < 0) {
    startOffset = 6;
  }

  for (let i = 0; i < startOffset; i++) {
    const empty =
      document.createElement("div");

    calendarGrid.append(empty);
  }

  const plannedItems = loadCalendarItems();

  for (
    let day = 1;
    day <= lastDay.getDate();
    day++
  ) {
    const date =
      new Date(year, month, day);

    const button =
      document.createElement("button");

    button.type = "button";
    button.className = "calendarDay";
    button.textContent = day;

    const dateKey =
      `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

    const hasItems =
      plannedItems.some(
        item =>
          jePolozkaProDatum(
            item,
            dateKey
          )
      ) || window.LubaNoteGooglePlanGC4?.hasDay(dateKey) === true;

    if (hasItems) {
      button.classList.add("hasItems");
    }

    const today = new Date();

    if (
      date.toDateString() ===
      today.toDateString()
    ) {
      button.classList.add("today");
    }

    if (
      date.toDateString() ===
      calendarSelectedDay.toDateString()
    ) {
      button.classList.add("selected");
    }

    button.addEventListener(
      "click",
      () => {
        calendarSelectedDay = date;

        renderCalendar();
        renderCalendarAgenda();
      }
    );

    calendarGrid.append(button);
  }

  renderCalendarAgenda();

  if (
    dayDetailScreen &&
    dayDetailScreen.hidden === false &&
    dayDetailItems
  ) {
    if (dayDetailTitle) dayDetailTitle.textContent = formatCalendarDate(calendarSelectedDay);
    renderCalendarItems(dayDetailItems);
  }
  window.LubaNoteGooglePlanGC4?.ensure();
}


function renderCalendarItems(targetElement) {
  targetElement.innerHTML = "";

  const year =
    calendarSelectedDay.getFullYear();

  const month =
    String(
      calendarSelectedDay.getMonth() + 1
    ).padStart(2, "0");

  const day =
    String(
      calendarSelectedDay.getDate()
    ).padStart(2, "0");

  const dateKey =
    `${year}-${month}-${day}`;

  /*
   * 658R – řazení agendy musí používat skutečný termín ve vybraném dni.
   *
   * Opakovaná poznámka si v `plannedAt` ponechává původní datum začátku
   * opakování. Kdybychom řadili přímo podle `plannedAt`, opakované a běžné
   * položky by se rozdělily podle různých kalendářních dnů a až potom by se
   * u opakovaných zobrazil čas aktuálního výskytu. Výsledek pak mohl být
   * např. 08:00 → 08:15 → 10:01 → 06:30.
   *
   * Pro opakovanou položku proto už PŘED sortem vytvoříme efektivní termín
   * z právě vybraného data + jejího času. Stejnou hodnotu pak používáme i
   * při renderu a otevření rychlého menu.
   */
  const ziskejEfektivniTerminProDen = (item) => {
    const planovanyTermin =
      typeof item?.plannedAt === "string"
        ? item.plannedAt
        : "";

    if (item?.sourceType === "recurring-note") {
      const cas =
        planovanyTermin.slice(11, 16) ||
        "00:00";

      return `${dateKey}T${cas}`;
    }

    return planovanyTermin;
  };

  const items =
    [...loadCalendarItems(), ...(window.LubaNoteGooglePlanGC4?.itemsForDay(dateKey) || [])]
      .filter(
        item =>
          jePolozkaProDatum(
            item,
            dateKey
          )
      )
      .sort((a, b) =>
        ziskejEfektivniTerminProDen(a)
          .localeCompare(
            ziskejEfektivniTerminProDen(b)
          )
      );

  /* 544 – jednotný dvouřádkový Planner layout.
     Oblast bereme ze zdrojové poznámky, aby první řádek
     obsahoval jen metadata a název měl celý vlastní řádek. */
  const noteById = new Map(
    loadTask()
      .filter((note) => note?.id)
      .map((note) => [note.id, note])
  );

  if (items.length === 0) {
    targetElement.textContent =
      "Na tento den není nic naplánováno.";

    return;
  }

  items.forEach((item) => {
    // GC4: external items never enter native reminder/editor/swipe handlers.
    if (item.sourceType === 'google-event' || item.sourceType === 'google-task') {
      window.LubaNoteGooglePlanGC4?.renderRow(targetElement,item);
      return;
    }
    const row =
      document.createElement("div");

    row.className =
      "calendarAgendaItem";

    if (item.completed === true) {
      row.classList.add("completed");
    }

    const efektivniTermin =
      ziskejEfektivniTerminProDen(item);

    const time =
      document.createElement("div");

    time.className =
      "calendarAgendaTime";

    time.textContent =
      efektivniTermin.slice(11, 16);

    const jeCelaPoznamka = [
      "recurring-note",
      "reminder",
      "planned-note"
    ].includes(item.sourceType);

    const text =
      document.createElement("div");

    text.className =
      "calendarAgendaText";

    const meta =
      document.createElement("div");

    meta.className =
      "calendarAgendaMeta";

    const sourceNote =
      noteById.get(item.sourceNoteId) || null;

    const areaIcon =
      window.LubaNoteIcons?.vytvorHostitele?.(
        sourceNote?.area === "work"
          ? "prace"
          : "soukrome",
        ["calendarAgendaMetaIcon", "calendarAgendaAreaIcon"]
      );

    if (areaIcon) {
      meta.append(areaIcon);
    }

    /*
     * Typ položky je nyní pouze v metadatech.
     * Samostatný úkol používá kolečko s fajfkou (ikona `ukol`),
     * aby se nepletl s poznámkou ani s TODO checkboxem v editoru.
     */
    const typovaIkona =
      window.LubaNoteIcons?.vytvorHostitele?.(
        jeCelaPoznamka
          ? "poznamky"
          : "ukol",
        [
          "calendarAgendaMetaIcon",
          "calendarAgendaTypeIcon",
          jeCelaPoznamka
            ? "calendarAgendaTypeNote"
            : "calendarAgendaTypeTask"
        ]
      );

    if (typovaIkona) {
      meta.append(typovaIkona);
    }

    const maPripominku =
      item.sourceType === "recurring-note" ||
      item.sourceType === "reminder" ||
      item.sourceType === "planned-note"
        ? item.reminder === true
        : window.LubaNoteReminders
            ?.jePlanovanaPripominkaZapnuta?.(item) === true;

    if (maPripominku) {
      const bellIcon =
        window.LubaNoteIcons?.vytvorHostitele?.(
          "zvonek",
          ["calendarAgendaMetaIcon", "calendarAgendaReminderIcon"]
        );

      if (bellIcon) {
        meta.append(bellIcon);
      }
    }

    if (item.sourceType === "recurring-note") {
      const repeatIcon =
        window.LubaNoteIcons?.vytvorHostitele?.(
          "opakovat",
          ["calendarAgendaMetaIcon", "calendarAgendaRepeatIcon"]
        );

      if (repeatIcon) {
        meta.append(repeatIcon);
      }
    }

    const title =
      document.createElement("div");

    title.className =
      "calendarAgendaTitle";
    title.textContent = item.text || "Bez názvu";
    title.title = item.text || "Bez názvu";

    text.append(meta, title);

    const menuButton =
      document.createElement("button");
    menuButton.type = "button";
    menuButton.className =
      "calendarAgendaMenu lubaIconOnlyButton";
    menuButton.setAttribute(
      "aria-label",
      `Akce pro ${item.text || "úkol"}`
    );

    window.LubaNoteIcons?.nastavJenIkonu?.(
      menuButton,
      "vice",
      ["calendarAgendaMenuIcon"]
    );

    const reminderKind =
      jeCelaPoznamka ? "note" : "planned";
    const reminderId =
      jeCelaPoznamka
        ? item.sourceNoteId
        : item.id;

    menuButton.addEventListener(
      "click",
      (event) => {
        event.stopPropagation();
        window.LubaNoteReminders
          ?.otevriMenuPlanovace?.(
            reminderKind,
            reminderId,
            efektivniTermin
          );
      }
    );

    /* PATCH 661E – celý vizuální obsah řádku je jeden swipe blok.
       Swipe engine tak neposouvá čas, text a menu jako tři samostatné vrstvy. */
    const swipeContent = document.createElement("div");
    swipeContent.className = "calendarAgendaSwipeContent";
    swipeContent.append(time, text, menuButton);
    row.append(swipeContent);

    window.LubaNoteSwipe?.pridejHotovo?.(
      row,
      {
        isCompleted: () => item.completed === true,
        onComplete: async () => {
          await window.LubaNoteReminders
            ?.prepniDokonceniPolozkyGestem?.(
              reminderKind,
              reminderId,
              efektivniTermin,
              "planner"
            );

          setTimeout(() => {
            if (targetElement.isConnected) {
              renderCalendarItems(targetElement);
            }
          }, 160);
        },
        onRestore: async () => {
          await window.LubaNoteReminders
            ?.prepniDokonceniPolozkyGestem?.(
              reminderKind,
              reminderId,
              efektivniTermin,
              "planner"
            );

          setTimeout(() => {
            if (targetElement.isConnected) {
              renderCalendarItems(targetElement);
            }
          }, 160);
        },
        onDelete: () => {
          window.LubaNoteReminders
            ?.otevriSmazaniPolozkyGestem?.(
              reminderKind,
              reminderId,
              efektivniTermin,
              "planner"
            );
        }
      }
    );

    row.addEventListener("click", async () => {
      await openTaskEditorById(item.sourceNoteId);

      if (
        document.getElementById("taskModal")
          ?.dataset?.taskId !==
          String(item.sourceNoteId)
      ) {
        return;
      }

      setTimeout(() => {
        const editor = window.LubaNoteEditorV2?.ziskejEditorElement?.();
        const plannedLink = editor?.querySelector(
          `[data-planned-item-id="${item.id}"]`
        );
        if (!editor || !plannedLink) return;

        const editorRect = editor.getBoundingClientRect();
        const linkRect = plannedLink.getBoundingClientRect();
        const targetTop =
          editor.scrollTop +
          (linkRect.top - editorRect.top) -
          (editor.clientHeight / 2) +
          (linkRect.height / 2);

        editor.scrollTo({
          top: Math.max(0, targetTop),
          behavior: "smooth"
        });
      }, 150);
    });

    targetElement.append(row);
  });
}

function renderCalendarAgenda() {
  if (calendarSelectedDateText) {
    calendarSelectedDateText.textContent =
      formatCalendarDate(calendarSelectedDay);
  } else if (calendarSelectedDate) {
    calendarSelectedDate.textContent =
      formatCalendarDate(calendarSelectedDay);
  }
    if (calendarWeekNumber) {
  const cisloTydne =
    ziskejCisloTydne(calendarSelectedDay);

  calendarWeekNumber.textContent =
    window.LubaNoteI18n?.t?.(
      "calendar.weekNumber",
      `${cisloTydne}. týden`,
      { value: cisloTydne }
    ) || `${cisloTydne}. týden`;
}

  renderCalendarItems(
    calendarDayItems
  );
}


calendarPrevMonth.addEventListener(
  "click",
  () => {
    calendarCurrentDate.setMonth(
      calendarCurrentDate.getMonth() - 1
    );

    renderCalendar();
  }
);


calendarNextMonth.addEventListener(
  "click",
  () => {
    calendarCurrentDate.setMonth(
      calendarCurrentDate.getMonth() + 1
    );

    renderCalendar();
  }
);

function renderRecurringOverview() {
  recurringOverviewItems.innerHTML = "";

  const opakovanePoznamky =
    loadTask().filter(
      (note) =>
        note?.id &&
        note.isSecret !== true &&
        note.completed !== true &&
        note.date &&
        note.repeat?.enabled === true
    );

  if (opakovanePoznamky.length === 0) {
    recurringOverviewItems.textContent =
      window.LubaNoteI18n?.t?.(
        "recurring.none",
        "Žádné opakované úkoly."
      ) || "Žádné opakované úkoly.";

    return;
  }

  opakovanePoznamky.forEach((note) => {
    const radek =
      document.createElement("button");

    radek.type = "button";
    radek.className =
      "recurringOverviewItem";

    const nazev =
      document.createElement("div");

    nazev.className =
      "recurringOverviewItemTitle";

    nazev.textContent =
      note.title ||
      window.LubaNoteI18n?.t?.(
        "reminders.untitled",
        "Bez názvu"
      ) ||
      "Bez názvu";

    const popis =
      document.createElement("div");

    popis.className =
      "recurringOverviewItemRule";

    popis.textContent =
      window.LubaNoteRecurring
        ?.formatujPravidlo?.(note.repeat) ||
      window.LubaNoteI18n?.t?.(
        "recurring.repeat",
        "Opakování"
      ) ||
      "Opakování";

    const priste =
      document.createElement("div");

    priste.className =
      "recurringOverviewItemNext";

    const dalsiDatum =
      window.LubaNoteRecurring
        ?.vypocitejPristiTermin?.(
          note.date,
          note.repeat,
          new Date()
        ) || null;

    if (dalsiDatum) {
      const locale =
        window.LubaNoteI18n?.ziskejLocale?.() ||
        "cs-CZ";

      const datumCas =
        `${dalsiDatum.toLocaleDateString(locale)} • ${
          dalsiDatum.toLocaleTimeString(locale, {
            hour: "2-digit",
            minute: "2-digit"
          })
        }`;

      priste.textContent =
        window.LubaNoteI18n?.t?.(
          "recurring.next",
          `Příště: ${datumCas}`,
          { value: datumCas }
        ) || `Příště: ${datumCas}`;
    } else {
      priste.textContent =
        window.LubaNoteI18n?.t?.(
          "recurring.noNext",
          "Série už nemá další termín."
        ) || "Série už nemá další termín.";
    }

    radek.append(
      nazev,
      popis,
      priste
    );

    radek.addEventListener("click", () => {
      openTaskEditorById(note.id);
    });

    recurringOverviewItems.append(radek);
  });
}



window.addEventListener(
  "lubanote:language-change",
  () => {
    if (typeof renderCalendar === "function") {
      renderCalendar();
    }

    if (
      recurringOverviewScreen &&
      !recurringOverviewScreen.hidden &&
      typeof renderRecurringOverview === "function"
    ) {
      renderRecurringOverview();
    }
  }
);


/* PATCH 543 – CoreV2 Planner backlink.
   Po tapu na podtržený naplánovaný text otevřeme modul Plán rovnou na
   dni dané Planner položky. Navigace přes plannerModuleButton zachová
   jediný existující modulový flow; až potom přepíšeme výchozí dnešek
   cílovým datem a překreslíme kalendář/agenda. */
function otevriPlanovanouPolozkuVPlanu(plannedItemId) {
  const id = String(plannedItemId || "").trim();
  if (!id || typeof loadPlannedItems !== "function") {
    return false;
  }

  const item = loadPlannedItems().find(
    (polozka) => String(polozka?.id || "") === id
  );

  const datumText = String(item?.plannedAt || "").slice(0, 10);
  const match = datumText.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    return false;
  }

  const rok = Number(match[1]);
  const mesic = Number(match[2]) - 1;
  const den = Number(match[3]);
  const cilovyDen = new Date(rok, mesic, den);

  if (Number.isNaN(cilovyDen.getTime())) {
    return false;
  }

  document.getElementById("plannerModuleButton")?.click();

  calendarCurrentDate = new Date(rok, mesic, 1);
  calendarSelectedDay = cilovyDen;
  renderCalendar();

  return true;
}

window.LubaNoteCalendar = {
  ...(window.LubaNoteCalendar || {}),
  obnovPoZmene: () => {
    renderCalendar();
  },
  otevriPlanovanouPolozku: otevriPlanovanouPolozkuVPlanu
};
