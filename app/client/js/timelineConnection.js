/**
 * Connector for ARTIST → ARTWORKS: instead of a plain <select multiple>, the artworks are chosen
 * on a timeline and collected in a palette. A hidden <select multiple> holds the selection,
 * the timeline and the palette only display it.
 */
import {dom}         from "../../../framework/client/js/util/dom.js";
import {ONE_TO_MANY} from "../../../framework/client/js/types.js";
import {ARTIST, ARTWORK, EPOCH, EPOCH_ARTIST} from "./appTypes.js";

export { projectTimelineConnection }

const START = 1400;
const END   = 1680;
const STEP  = 50;

const COLORS = {
    "0": "#C2416B", // Botticelli
    "1": "#1E8A5C", // Leonardo
    "2": "#2C4BD1", // Velázquez
    "3": "#B8860B", // Rembrandt
    "4": "#E3412B", // Caravaggio
};
const UNASSIGNED_COLOR = "#bbb";
const colorOf = artistId => COLORS[artistId] ?? "#555";

// memoryDB has no year for artworks yet
const ARTWORK_YEARS = { "0": 1480, "1": 1485, "2": 1503, "3": 1656, "4": 1642 };

const yearOfArtwork = artwork => artwork.year ?? ARTWORK_YEARS[artwork.id] ?? null;
const yearOfDate    = isoDate => isoDate ? Number(String(isoDate).slice(0, 4)) : null;
const position      = year => `${((year - START) / (END - START)) * 100}%`;
const clampYear     = year => Math.max(START, Math.min(END, year));

const EPOCH_YEARS = {
    "0": { from: -800, to:  500, color: "#9a9a9a" },
    "1": { from: 1150, to: 1500, color: "#7d6bb3" },
    "2": { from: 1420, to: 1600, color: "#c08a3e" },
    "3": { from: 1600, to: 1750, color: "#4f86b0" },
    "4": { from: 1860, to: 1900, color: "#5aa58a" },
};
const EPOCH_NAMES = { Classic: "Klassik", Gothic: "Gotik", Renaissance: "Renaissance", Baroque: "Barock", Impressionism: "Impressionismus" };
const epochName   = epoch => EPOCH_NAMES[epoch.displayedAs] ?? epoch.displayedAs;

const DRAG_TYPE     = "text/x-artwork-id";
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// The DevRelationService counts new ids from the table size at the time it is created.
// A fresh instance per save can hand out an id that already exists, so we keep one per relation and app.
const relationServices = new WeakMap();  // workbenchController → Map(relationId → service)
const relationServiceFor = (workbenchController, relationId) => {
    if (!relationServices.has(workbenchController)) relationServices.set(workbenchController, new Map());
    const services = relationServices.get(workbenchController);
    if (!services.has(relationId)) services.set(relationId, workbenchController.getRelationService(relationId));
    return services.get(relationId);
};

/**
 * @param { RelationMetaType } rel_meta - the ARTIST_ARTWORK relation, seen from the artist
 * @param entity - the artist in the workbench; inside the dialog you can switch to another artist
 * @return { [HTMLDivElement, HTMLDivElement] } label and content, like every connector
 */
const projectTimelineConnection = (workbenchController, rel_meta, entityName, entity) => {

    const isOneToMany = rel_meta.cardinality === ONE_TO_MANY;
    const artistKey   = rel_meta.oneFK;
    const artworkKey  = rel_meta.manyFK;
    const dialogId    = `${rel_meta.relationId}_timeline_dialog_${entity.id}`;
    const ourColor    = colorOf(entity.id);

    let current = entity;  // the artist the dialog is choosing for

    const [labelEl, divEl] = dom(`
        <div>${rel_meta.oneLabel}</div>
        <div class="timeline-select" style="--color:${ourColor}">
            <ul class="chosen"></ul>
            <button type="button" class="open tl-fab" commandfor="${dialogId}" command="show-modal">
                <span class="tl-fab-icon" aria-hidden="true"></span>
                Werke auf der Timeline wählen
            </button>
            <dialog id="${dialogId}" class="timeline-dialog" style="--color:${ourColor}">
                <header class="tl-header">
                    <h3>Werke von <span class="tl-who">${entity.displayedAs}</span></h3>
                    <button type="button" class="tl-close" commandfor="${dialogId}" command="close"
                            aria-label="Schliessen und speichern" title="Schliessen und speichern">×</button>
                </header>
                <div class="tl-epoch-row" role="group" aria-label="Epoche">
                    <span class="tl-epoch-label">Epoche</span>
                    <span class="tl-epochs"></span>
                </div>
                <div class="tl-board">
                    <div class="tl-axis" aria-hidden="true"></div>
                    <div class="tl-rows-wrap">
                        <div class="tl-band-layer" aria-hidden="true"><div class="tl-band" hidden></div></div>
                        <div class="tl-rows"></div>
                    </div>
                </div>
                <section class="tl-palette" aria-label="Palette">
                    <div class="tl-palette-board" tabindex="0">
                        <ul class="tl-blobs"></ul>
                        <button type="button" class="tl-rotate prev" aria-label="Vorheriges Werk">‹</button>
                        <button type="button" class="tl-rotate next" aria-label="Nächstes Werk">›</button>
                        <div class="tl-center">
                            <div class="tl-front" hidden>
                                <img alt="">
                                <strong></strong>
                                <span></span>
                                <button type="button" class="tl-front-remove">Aus Palette entfernen</button>
                            </div>
                            <p class="tl-empty">Noch keine Werke in der Palette. Klick auf einen Punkt im Zeitstrahl.</p>
                        </div>
                    </div>
                </section>
                <select multiple hidden name="${rel_meta.relationId}"></select>
            </dialog>
        </div>
    `);

    const chosenEl       = divEl.querySelector(".chosen");
    const dialogEl       = divEl.querySelector("dialog");
    const axisEl         = divEl.querySelector(".tl-axis");
    const rowsEl         = divEl.querySelector(".tl-rows");
    const blobsEl        = divEl.querySelector(".tl-blobs");
    const emptyEl        = divEl.querySelector(".tl-empty");
    const selectEl       = divEl.querySelector("select");
    const epochsEl       = divEl.querySelector(".tl-epochs");
    const whoEl          = divEl.querySelector(".tl-who");
    const bandEl         = divEl.querySelector(".tl-band");
    const paletteBoardEl = divEl.querySelector(".tl-palette-board");
    const frontEl        = divEl.querySelector(".tl-front");
    const prevEl         = divEl.querySelector(".tl-rotate.prev");
    const nextEl         = divEl.querySelector(".tl-rotate.next");

    let artists   = [];
    let artworks  = [];
    let relations = [];
    let epochs    = [];
    let epochsOf  = {};  // artistId → [epochId]

    let activeEpoch  = null;
    let frontId      = null;
    let lastSelected = null;

    // drag and drop changes, saved when the dialog closes
    const pendingOwner = new Map();  // artworkId → artistId, or null when it goes back to unassigned
    const movedFrom    = new Map();  // artworkId → where it was before it went into the palette

    const ownerOf     = artworkId => relations.find(rel => rel[artworkKey] === artworkId)?.[artistKey] ?? null;
    const ownerShown  = artworkId => pendingOwner.has(artworkId) ? pendingOwner.get(artworkId) : ownerOf(artworkId);
    const colorShown  = artworkId => ownerShown(artworkId) === null ? UNASSIGNED_COLOR : colorOf(ownerShown(artworkId));
    const yearShown   = artwork   => yearOfArtwork(artwork);
    const artistById  = artistId  => artists.find(artist => artist.id === artistId);
    const artworkById = artworkId => artworks.find(work => work.id === artworkId);
    const optionOf    = artworkId => selectEl.querySelector(`option[value="${artworkId}"]`);
    const selectedIds = () => [...selectEl.selectedOptions].map(option => option.value);
    const notifySelection = () => selectEl.dispatchEvent(new Event("change"));

    // only a circle in the artwork's color follows the mouse, without title or tooltip
    const dragCircleFor = el => {
        const dot    = el.querySelector(".dot");
        const shape  = dot ?? el;
        const color  = dot ? getComputedStyle(dot).backgroundColor : getComputedStyle(el).borderTopColor;
        const size   = shape.offsetWidth;
        const circle = document.createElement("div");
        circle.className = "tl-drag-circle";
        circle.style.cssText = `width:${size}px; height:${size}px; background:${color};`;
        document.body.append(circle);
        setTimeout(() => circle.remove());
        return [circle, size / 2, size / 2];
    };

    const makeDraggable = (el, artworkId) => {
        el.draggable = true;
        el.addEventListener("dragstart", event => {
            event.dataTransfer.setData(DRAG_TYPE, artworkId);
            event.dataTransfer.effectAllowed = "move";
            event.dataTransfer.setDragImage(...dragCircleFor(el));
            rowsEl.classList.add("dropping");
        });
        el.addEventListener("dragend", () => rowsEl.classList.remove("dropping"));
    };

    // ---------- workbench list and hidden select ----------

    const renderChosen = () => {
        const ours = artworks.filter(work => ownerOf(work.id) === entity.id);
        chosenEl.innerHTML = ours.length
            ? ours.map(work => `<li data-id="${work.id}">${work.displayedAs}</li>`).join("")
            : `<li class="none">noch keine Werke</li>`;
        chosenEl.querySelectorAll("li[data-id]").forEach(li =>
            li.onclick = () => workbenchController.selectId(ARTWORK, li.dataset.id));
    };

    const renderOptions = () => {
        selectEl.innerHTML = artworks
            .map(work => `<option value="${work.id}" ${ownerOf(work.id) === current.id ? "selected" : ""}>${work.displayedAs}</option>`)
            .join("");
    };

    // ---------- timeline ----------

    const projectPoint = (work, color, extraClass = "") => {
        const year  = yearShown(work);
        const label = year ? `${work.displayedAs}, ${year}` : work.displayedAs;
        const [point] = dom(`
            <button type="button" class="tl-point ${extraClass}" data-id="${work.id}" style="--c:${color}" aria-label="${label}">
                <span class="tl-tip">
                    ${work.pictureUrl ? `<img src="${work.pictureUrl}" alt="" loading="lazy">` : ""}
                    ${label}
                </span>
            </button>`);
        if (year) point.style.left = position(year);
        if (ownerShown(work.id) === null) makeDraggable(point, work.id);
        if (pendingOwner.has(work.id)) point.classList.add("pending");
        const img = point.querySelector("img");
        if (img) img.onerror = () => img.remove();

        point.onclick = () => {
            const option = optionOf(work.id);
            option.selected = !option.selected;
            // an artwork of another artist moves into the current row right away,
            // an unassigned one stays neutral until the selection is saved
            const owner = ownerShown(work.id);
            if (option.selected && owner !== null && owner !== current.id) {
                if (pendingOwner.has(work.id)) movedFrom.set(work.id, pendingOwner.get(work.id));
                pendingOwner.set(work.id, current.id);
                renderTimeline();
            }
            notifySelection();
            if (option.selected) {
                const shown = rowsEl.querySelector(`.tl-point[data-id="${work.id}"]`);
                fallIntoPalette(shown, work.id, colorShown(work.id));
            }
        };
        return point;
    };

    const renderAxis = () => {
        axisEl.innerHTML = "";
        for (let year = Math.ceil(START / STEP) * STEP; year <= END; year += STEP) {
            axisEl.append(...dom(`<span class="tl-tick" data-year="${year}" style="left:${position(year)}">${year}</span>`));
        }
    };

    const renderArtistRow = artist => {
        const born = yearOfDate(artist.birthDate);
        const died = yearOfDate(artist.deathDate);
        const [row] = dom(`
            <div class="tl-row ${artist.id === current.id ? "current" : ""}" data-artist="${artist.id}" style="--c:${colorOf(artist.id)}">
                <div class="tl-label">
                    <button type="button" class="tl-artist" aria-pressed="${artist.id === current.id}" title="Werke für ${artist.displayedAs} wählen">${artist.displayedAs}</button>
                    <span>${born ?? "?"}–${died ?? "?"}</span>
                </div>
                <div class="tl-track">
                    ${born && died ? `<span class="tl-life" style="left:${position(born)}; width:calc(${position(died)} - ${position(born)})"></span>` : ""}
                </div>
            </div>`);
        row.onclick = event => {
            if (!event.target.closest(".tl-point")) switchTo(artist);
        };
        const track = row.querySelector(".tl-track");
        const [pool] = dom(`<div class="tl-pool"></div>`);
        track.append(pool);
        const works = artworks
            .filter(work => ownerShown(work.id) === artist.id)
            .sort((a, b) => (yearShown(a) ?? 0) - (yearShown(b) ?? 0));

        works.forEach((work, i) => {
            const prev = works[i - 1];
            const next = works[i + 1];
            let shift = "";
            if (next && yearShown(next) - yearShown(work) < 12) shift = "up";      // keep close points apart
            if (prev && yearShown(work) - yearShown(prev) < 12) shift = "down";
            if (!yearShown(work)) {
                pool.append(projectPoint(work, colorOf(artist.id), "pooled no-year"));
                return;
            }
            track.append(projectPoint(work, colorOf(artist.id), shift));
        });
        makeDropTarget(track, artist);
        return row;
    };

    const renderUnassignedRow = () => {
        const unassigned = artworks.filter(work => ownerShown(work.id) === null);
        const [row] = dom(`
            <div class="tl-row unassigned" style="--c:${UNASSIGNED_COLOR}">
                <div class="tl-label"><strong>Noch nicht zugeordnet</strong></div>
                <div class="tl-track"><div class="tl-pool"></div></div>
            </div>`);
        const track = row.querySelector(".tl-track");
        const pool  = row.querySelector(".tl-pool");

        // waiting artworks are grouped on the right instead of sitting on their year
        unassigned
            .sort((a, b) => (yearShown(a) ?? Infinity) - (yearShown(b) ?? Infinity))
            .forEach(work => {
                const point = projectPoint(work, UNASSIGNED_COLOR, "unassigned pooled");
                point.style.left = "";
                pool.append(point);
            });
        makeDropTarget(track, null);
        return row;
    };

    const renderTimeline = () => {
        const byBirth = [...artists].sort((a, b) => yearOfDate(a.birthDate) - yearOfDate(b.birthDate));
        rowsEl.replaceChildren(...byBirth.map(renderArtistRow), renderUnassignedRow());
        applyEpoch();
    };

    // artist === null is the row "Noch nicht zugeordnet"; dropping only changes the artist, never the year
    const makeDropTarget = (track, artist) => {
        const isArtworkDrag = event => event.dataTransfer.types.includes(DRAG_TYPE);

        track.addEventListener("dragover", event => {
            if (!isArtworkDrag(event)) return;
            event.preventDefault();
            track.classList.add("drag-over");
        });
        track.addEventListener("dragleave", event => {
            if (!track.contains(event.relatedTarget)) track.classList.remove("drag-over");
        });
        track.addEventListener("drop", event => {
            if (!isArtworkDrag(event)) return;
            event.preventDefault();
            track.classList.remove("drag-over");
            rowsEl.classList.remove("dropping");

            const id = event.dataTransfer.getData(DRAG_TYPE);
            movedFrom.delete(id);
            if (artist) {
                pendingOwner.set(id, artist.id);
                optionOf(id).selected = artist.id === current.id;
            } else {
                if (ownerOf(id) === null) pendingOwner.delete(id);
                else pendingOwner.set(id, null);
                optionOf(id).selected = false;
            }
            renderTimeline();
            notifySelection();

            const point = rowsEl.querySelector(`.tl-point[data-id="${id}"]`);
            if (point && !reducedMotion()) {
                point.animate([{ scale: "2" }, { scale: "1" }], { duration: 300, easing: "ease-out" });
            }
        });
    };

    // ---------- epochs ----------

    const renderEpochs = () => {
        const visible = epochs
            .filter(epoch => EPOCH_YEARS[epoch.id] && EPOCH_YEARS[epoch.id].to > START && EPOCH_YEARS[epoch.id].from < END)
            .sort((a, b) => EPOCH_YEARS[a.id].from - EPOCH_YEARS[b.id].from);

        epochsEl.replaceChildren(...visible.map(epoch => {
            const { from, to, color } = EPOCH_YEARS[epoch.id];
            const [button] = dom(`
                <button type="button" class="tl-epoch" data-epoch="${epoch.id}" style="--epoch:${color}" title="${epochName(epoch)}, ca. ${from}–${to}">
                    ${epochName(epoch)} <b class="tl-epoch-years">${from}–${to}</b>
                </button>`);
            button.onclick = () => {
                activeEpoch = activeEpoch === epoch.id ? null : epoch.id;
                applyEpoch();
            };
            return button;
        }));
        applyEpoch();
    };

    const applyEpoch = () => {
        epochsEl.querySelectorAll(".tl-epoch").forEach(button =>
            button.setAttribute("aria-pressed", String(button.dataset.epoch === activeEpoch)));

        bandEl.hidden = activeEpoch === null;
        if (activeEpoch !== null) {
            const { from, to, color } = EPOCH_YEARS[activeEpoch];
            bandEl.style.left  = position(clampYear(from));
            bandEl.style.width = `calc(${position(clampYear(to))} - ${position(clampYear(from))})`;
            bandEl.style.setProperty("--epoch", color);
        }
        markEpochOnAxis();
        rowsEl.querySelectorAll(".tl-row[data-artist]").forEach(row => {
            const inEpoch = (epochsOf[row.dataset.artist] ?? []).includes(activeEpoch);
            row.classList.toggle("dimmed", activeEpoch !== null && !inEpoch);
        });
    };

    // start and end year of the active epoch appear bold on the axis,
    // an edge outside the timeline marks the first or last year instead
    const markEpochOnAxis = () => {
        renderAxis();
        if (activeEpoch === null) return;

        const { from, to, color } = EPOCH_YEARS[activeEpoch];
        const ticks = [...axisEl.querySelectorAll(".tl-tick")];
        const markEdge = (year, outsideTick) => {
            if (outsideTick) {
                outsideTick.classList.add("tl-tick-epoch");
                outsideTick.style.setProperty("--epoch", color);
                return;
            }
            ticks.forEach(tick => {
                if (Math.abs(tick.dataset.year - year) < STEP / 2) tick.hidden = true;
            });
            axisEl.append(...dom(`<span class="tl-tick tl-tick-epoch" style="left:${position(year)}; --epoch:${color}">${year}</span>`));
        };
        markEdge(from, from < START && ticks[0]);
        markEdge(to,   to   > END   && ticks.at(-1));
    };

    // ---------- palette ----------

    // the front blob sits at the top of the ring, the others fan out to both sides
    const placeOnRing = (item, index, count, frontIndex) => {
        let offset = index - frontIndex;
        if (offset >  count / 2) offset -= count;
        if (offset < -count / 2) offset += count;
        const step  = count > 1 ? Math.min(24, 300 / count) : 0;
        const angle = (90 - offset * step) * Math.PI / 180;
        item.style.left = `${50 - 41 * Math.cos(angle)}%`;
        item.style.top  = `${50 - 36 * Math.sin(angle)}%`;
        item.classList.toggle("in-front", offset === 0);
    };

    const ownerNote = artworkId => {
        if (ownerShown(artworkId) === null) return "noch ohne Künstler:in";
        const owner = ownerOf(artworkId);
        if (owner === current.id) return current.displayedAs;
        if (owner === null)       return "noch ohne Künstler:in";
        return `bisher ${artistById(owner)?.displayedAs ?? "?"}`;
    };

    const showFront = () => {
        frontEl.hidden = frontId === null;
        if (frontId === null) return;

        const work = artworkById(frontId);
        const year = yearShown(work);
        const img  = frontEl.querySelector("img");
        img.hidden = !work.pictureUrl;
        if (work.pictureUrl) {
            img.src = work.pictureUrl;
            img.onerror = () => img.hidden = true;
        }
        frontEl.querySelector("strong").textContent = year ? `${work.displayedAs}, ${year}` : work.displayedAs;
        frontEl.querySelector("span").textContent   = ownerNote(frontId);
    };

    const updateRing = () => {
        const selected = selectedIds();
        const index = Math.max(0, selected.indexOf(frontId));
        frontId = selected[index] ?? null;
        [...blobsEl.children].forEach((item, i) => placeOnRing(item, i, selected.length, index));
        prevEl.hidden = nextEl.hidden = selected.length < 2;
        showFront();
    };

    const rotate = direction => {
        const selected = selectedIds();
        if (selected.length < 2) return;
        const index = Math.max(0, selected.indexOf(frontId));
        frontId = selected[(index + direction + selected.length) % selected.length];
        updateRing();
    };

    const deselect = artworkId => {
        optionOf(artworkId).selected = false;
        notifySelection();
    };

    const fallIntoPalette = (point, artworkId, color) => {
        const blob = blobsEl.querySelector(`[data-id="${artworkId}"] .dot`);
        if (!blob || reducedMotion()) return;

        const from = point.getBoundingClientRect();
        const to   = blob.getBoundingClientRect();
        const dx   = (to.left + to.width / 2) - (from.left + from.width / 2);
        const dy   = (to.top + to.height / 2) - (from.top + from.height / 2);
        const [drop] = dom(`<span class="tl-drop" style="left:${from.left + from.width / 2}px; top:${from.top + from.height / 2}px; background:${color}"></span>`);
        dialogEl.append(drop);  // inside the dialog, otherwise it is hidden behind the modal backdrop

        blob.style.opacity = "0";
        const frames = Array.from({ length: 11 }, (_, i) => {
            const t = i / 10;
            return { transform: `translate(${dx * t}px, ${dy * t * t}px)` };
        });
        drop.animate(frames, { duration: 600, easing: "linear" }).finished.then(() => {
            drop.remove();
            blob.style.opacity = "";
        });
    };

    const projectBlob = artworkId => {
        const work  = artworkById(artworkId);
        const owner = ownerShown(artworkId);
        const color = colorShown(artworkId);
        const [li] = dom(`
            <li data-id="${artworkId}" style="--blob:${color}">
                <button type="button" class="tl-blob" aria-label="${work.displayedAs}. Klicken: nach vorne, vorne: entfernen">
                    <span class="dot"></span>
                    <span class="tl-blob-info" aria-hidden="true">${work.displayedAs}</span>
                </button>
            </li>`);
        const blob = li.querySelector("button");
        blob.onclick = () => {
            if (frontId === artworkId) {
                deselect(artworkId);
            } else {
                frontId = artworkId;
                updateRing();
            }
        };
        makeDraggable(blob, artworkId);
        return li;
    };

    const renderSelection = () => {
        const selected = selectedIds();
        rowsEl.querySelectorAll(".tl-point").forEach(point =>
            point.setAttribute("aria-pressed", String(selected.includes(point.dataset.id))));

        const added = lastSelected ? selected.filter(id => !lastSelected.includes(id)) : [];
        if (added.length === 1) frontId = added[0];
        lastSelected = selected;

        blobsEl.replaceChildren(...selected.map(projectBlob));
        emptyEl.hidden = selected.length > 0;
        updateRing();
    };

    // ---------- loading and saving ----------

    const renderAll = () => {
        lastSelected = null;
        renderChosen();
        renderOptions();
        renderEpochs();
        renderTimeline();
        renderSelection();
    };

    const epochMeta = workbenchController.getMeta().getRelationMeta(EPOCH_ARTIST);

    const load = () => Promise.all([
            workbenchController.getAllEntities(ARTIST),
            workbenchController.getAllEntities(ARTWORK),
            relationServiceFor(workbenchController, rel_meta.relationId).getAll(),
            workbenchController.getAllEntities(EPOCH),
            relationServiceFor(workbenchController, EPOCH_ARTIST).getAll(),
        ])
        .then(([allArtists, allArtworks, allRelations, allEpochs, epochRelations]) => {
            artists   = allArtists;
            artworks  = allArtworks;
            relations = allRelations;
            epochs    = allEpochs;
            epochsOf  = {};
            epochRelations.forEach(rel => {
                (epochsOf[rel[epochMeta.manyFK]] ??= []).push(rel[epochMeta.oneFK]);
            });
            renderAll();
        })
        .catch(err => console.error("cannot load timeline data", err));

    const hasChanges = () => {
        const selected = selectedIds().sort().join();
        const saved    = artworks.filter(work => ownerOf(work.id) === current.id).map(work => work.id).sort().join();
        return selected !== saved || pendingOwner.size > 0;
    };

    // same approach as the select example in appProjectors.js: remove the old relations first, then add the new ones
    const saveIfChanged = () => hasChanges() ? save() : Promise.resolve();

    const save = () => {
        const ids = selectedIds();
        const relationService = relationServiceFor(workbenchController, rel_meta.relationId);

        return relationService.getAll()
            .then(allRelations => Promise.all(allRelations
                .filter(rel => rel[artistKey] === current.id
                    || pendingOwner.has(rel[artworkKey])
                    || (isOneToMany && ids.includes(rel[artworkKey])))
                .map(rel => relationService.removeById(rel.id))))
            .then(() => Promise.all(ids.map(artworkId =>
                relationService.add({ [artistKey]: current.id, [artworkKey]: artworkId }))))
            .then(() => Promise.all([...pendingOwner]
                .filter(([artworkId, artistId]) => artistId !== null && artistId !== current.id && !ids.includes(artworkId))
                .map(([artworkId, artistId]) => relationService.add({ [artistKey]: artistId, [artworkKey]: artworkId }))))
            .then(() => {
                pendingOwner.clear();
                movedFrom.clear();
            })
            .catch(err => console.error("cannot save the selection", err));
    };

    // ---------- events ----------

    selectEl.addEventListener("change", () => {
        // an artwork leaving the palette goes back to where it was, an own artwork to the unassigned row
        let timelineChanged = false;
        artworks.forEach(({ id }) => {
            if (optionOf(id).selected || ownerShown(id) !== current.id) return;
            if (movedFrom.has(id)) {
                pendingOwner.set(id, movedFrom.get(id));
                movedFrom.delete(id);
            } else {
                pendingOwner.delete(id);
            }
            if (ownerShown(id) === current.id) pendingOwner.set(id, null);
            timelineChanged = true;
        });
        if (timelineChanged) renderTimeline();
        renderSelection();
    });

    prevEl.onclick = () => rotate(-1);
    nextEl.onclick = () => rotate(+1);
    frontEl.querySelector(".tl-front-remove").onclick = () => {
        if (frontId) deselect(frontId);
    };

    let lastWheel = 0;
    paletteBoardEl.addEventListener("wheel", event => {
        event.preventDefault();
        if (Date.now() - lastWheel < 180) return;  // one blob per wheel notch
        lastWheel = Date.now();
        rotate(event.deltaY > 0 || event.deltaX > 0 ? 1 : -1);
    }, { passive: false });

    paletteBoardEl.addEventListener("keydown", event => {
        if (event.key === "ArrowRight") { event.preventDefault(); rotate(+1); }
        if (event.key === "ArrowLeft")  { event.preventDefault(); rotate(-1); }
    });

    const switchTo = artist => {
        if (artist.id === current.id) return;
        saveIfChanged().then(() => {
            current = artist;
            frontId = null;
            whoEl.textContent = artist.displayedAs;
            dialogEl.style.setProperty("--color", colorOf(artist.id));
            return load();
        });
    };

    // after switching inside the dialog, the workbench follows to the last chosen artist
    dialogEl.addEventListener("close", () => {
        saveIfChanged().then(() => current.id === entity.id
            ? load()
            : workbenchController.selectId(ARTIST, current.id));
    });

    // touch screens have no hover, so a tap opens the tooltip
    rowsEl.addEventListener("pointerdown", event => {
        if (event.pointerType !== "touch") return;
        const point = event.target.closest(".tl-point");
        rowsEl.querySelectorAll(".tl-point.tip-open").forEach(other => {
            if (other !== point) other.classList.remove("tip-open");
        });
        point?.classList.toggle("tip-open");
    });

    load();

    return [labelEl, divEl];
};
