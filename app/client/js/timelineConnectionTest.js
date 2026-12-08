import {test}                      from "../../../framework/client/js/util/test.js";
import {SiteController}            from "../../../framework/client/js/controller/siteController.js";
import {WorkbenchController}       from "../../../framework/client/js/controller/workbenchController.js";
import {DevServiceFactory}         from "../../../framework/client/js/service/dev/devServiceFactory.js";
import {projectTimelineConnection} from "./timelineConnection.js";
import {Meta}                      from "./meta.js";
import {memoryDB}                  from "./memoryDB.js";
import {ARTIST, ARTIST_ARTWORK}    from "./appTypes.js";

const BOTTICELLI = "0";
const LEONARDO   = "1";
const MONA_LISA  = "2";

const nextTick = () => new Promise(resolve => setTimeout(resolve, 10));

// every test works on its own copy of the data
const projectFor = async artistId => {
    const db   = structuredClone(memoryDB);
    const site = SiteController();
    await site.setServiceFactory(DevServiceFactory(Meta(), db));
    const relMeta = site.getMeta().getRelationMeta(ARTIST_ARTWORK);
    const artist  = db[ARTIST].find(a => a.id === artistId);
    const [_label, view] = projectTimelineConnection(WorkbenchController(site), relMeta, ARTIST, artist);
    await nextTick();
    return { db, view };
};

const selectedIds = view => [...view.querySelector("select").selectedOptions].map(option => option.value);
const ownerOf     = (db, artworkId) => db[ARTIST_ARTWORK].filter(rel => rel.artworkId === artworkId).map(rel => rel.artistId);
const closeDialog = view => view.querySelector("dialog").dispatchEvent(new Event("close"));
const dropOnto    = (track, artworkId) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.setData("text/x-artwork-id", artworkId);
    track.dispatchEvent(new DragEvent("drop", { dataTransfer, bubbles: true, cancelable: true }));
};

test("timeline: hidden select holds the saved artworks")(assert => {
    assert.async("botticelli", async () => {
        const { view } = await projectFor(BOTTICELLI);
        assert.is(selectedIds(view).join(), "0,1", "Primavera and Birth of Venus are selected");
        assert.is(view.querySelectorAll(".chosen li[data-id]").length, 2, "workbench lists both");
        assert.is(view.querySelectorAll(".tl-blobs li").length, 2, "palette shows both");
    });
});

test("timeline: clicking a point selects and deselects")(assert => {
    assert.async("mona lisa", async () => {
        const { view } = await projectFor(BOTTICELLI);
        const monaLisa = () => view.querySelector(`.tl-point[data-id="${MONA_LISA}"]`);
        const rowOf    = point => point.closest(".tl-row").dataset.artist;

        monaLisa().click();
        assert.is(selectedIds(view).includes(MONA_LISA), true, "selected in the hidden select");
        assert.is(monaLisa().getAttribute("aria-pressed"), "true", "point shows it");
        assert.is(rowOf(monaLisa()), BOTTICELLI, "the timeline shows what will be saved");
        assert.is(view.querySelector(".tl-blobs li.in-front").dataset.id, MONA_LISA, "new artwork is in front of the palette");

        monaLisa().click();
        assert.is(selectedIds(view).includes(MONA_LISA), false, "deselected again");
        assert.is(rowOf(monaLisa()), LEONARDO, "and back with leonardo");
    });
});

test("timeline: an own artwork leaving the palette goes to the unassigned row")(assert => {
    assert.async("primavera", async () => {
        const { view } = await projectFor(BOTTICELLI);
        const primavera = () => view.querySelector(`.tl-point[data-id="0"]`);

        primavera().click();
        assert.is(primavera().closest(".tl-row").classList.contains("unassigned"), true, "unassigned right away");

        primavera().click();
        assert.is(primavera().closest(".tl-row").classList.contains("unassigned"), true, "chosen again, it stays neutral");
        assert.is(view.querySelector('.tl-blobs li[data-id="0"]').style.getPropertyValue("--blob"), "#bbb", "and is grey in the palette");
    });
});

test("timeline: closing the dialog saves the selection")(assert => {
    assert.async("mona lisa moves to botticelli", async () => {
        const { db, view } = await projectFor(BOTTICELLI);
        view.querySelector(`.tl-point[data-id="${MONA_LISA}"]`).click();
        closeDialog(view);
        await nextTick();
        assert.is(ownerOf(db, MONA_LISA).join(), BOTTICELLI, "one artwork has exactly one artist");
    });
});

test("timeline: closing without changes keeps the relations")(assert => {
    assert.async("unchanged", async () => {
        const { db, view } = await projectFor(BOTTICELLI);
        const before = JSON.stringify(db[ARTIST_ARTWORK]);
        closeDialog(view);
        await nextTick();
        assert.is(JSON.stringify(db[ARTIST_ARTWORK]), before, "nothing was rewritten");
    });
});

test("timeline: relation ids stay unique over several saves")(assert => {
    assert.async("five saves", async () => {
        const { db, view } = await projectFor(BOTTICELLI);
        for (let i = 0; i < 5; i++) {
            view.querySelector(`.tl-point[data-id="${MONA_LISA}"]`).click();
            closeDialog(view);
            await nextTick();
        }
        const ids = db[ARTIST_ARTWORK].map(rel => rel.id);
        assert.is(new Set(ids).size, ids.length, "no duplicate ids");
    });
});

test("timeline: switching the artist inside the dialog")(assert => {
    assert.async("botticelli to leonardo", async () => {
        const { db, view } = await projectFor(BOTTICELLI);
        view.querySelector(`.tl-point[data-id="${MONA_LISA}"]`).click();
        view.querySelector(`.tl-row[data-artist="${LEONARDO}"] .tl-artist`).click();
        await nextTick();
        assert.is(ownerOf(db, MONA_LISA).join(), BOTTICELLI, "previous selection was saved when switching");
        assert.is(view.querySelector(".tl-who").textContent, "Leonardo", "title shows the new artist");
        assert.is(view.querySelector(".tl-row.current").dataset.artist, LEONARDO, "new artist is highlighted");
    });
});

test("timeline: epoch dims artists of other epochs")(assert => {
    assert.async("renaissance", async () => {
        const { view } = await projectFor(BOTTICELLI);
        view.querySelector('.tl-epoch[data-epoch="2"]').click();
        const dimmed = [...view.querySelectorAll(".tl-row.dimmed")].map(row => row.dataset.artist).sort().join();
        assert.is(dimmed, "2,3", "Velázquez and Rembrandt are not in the Renaissance data");
        assert.is(view.querySelector(".tl-band").hidden, false, "time span is marked");
    });
});

test("timeline: artworks without artist are in their own row")(assert => {
    assert.async("unassigned", async () => {
        const { view } = await projectFor(BOTTICELLI);
        assert.is(view.querySelectorAll(".tl-row.unassigned .tl-point").length, 3, "Las Meninas, Night Watch, Mary Magdalene");
        assert.is(view.querySelector(".tl-row.unassigned .tl-point").draggable, true, "they can be dragged onto a row");
    });
});

test("timeline: artworks from the palette can be dropped onto another row")(assert => {
    assert.async("reassign from the palette", async () => {
        const { db, view } = await projectFor(BOTTICELLI);
        const OTHER = "2";
        view.querySelector(`.tl-point[data-id="${MONA_LISA}"]`).click();
        dropOnto(view.querySelector(`.tl-row[data-artist="${OTHER}"] .tl-track`), MONA_LISA);
        dropOnto(view.querySelector(".tl-row.unassigned .tl-track"), "0");

        assert.is(selectedIds(view).join(), "1", "both left the palette");
        assert.is(view.querySelector(`.tl-row[data-artist="${OTHER}"] .tl-point[data-id="${MONA_LISA}"]`) !== null, true, "mona lisa sits in the other row");
        assert.is(view.querySelector(`.tl-pool .tl-point[data-id="0"]`) !== null, true, "primavera waits in the unassigned row");

        closeDialog(view);
        await nextTick();
        assert.is(ownerOf(db, MONA_LISA).join(), OTHER, "mona lisa belongs only to the other artist");
        assert.is(ownerOf(db, "0").length, 0, "primavera has no artist anymore");
        assert.is(ownerOf(db, "1").join(), BOTTICELLI, "birth of venus stays");
    });
});
