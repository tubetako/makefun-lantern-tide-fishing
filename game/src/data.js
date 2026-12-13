// Pelita Tide — species, quests and shop data.
// Every name is invented for this river: a kerosene-lantern ferry
// crossing in the old Nusantara, where the catch pays for lamp oil,
// rice, and the passengers waiting on the far bank at dawn.
const SPECIES = [
  { id:'silver', name:'Silver Ribbon', latin:'pita perak', color:'#cfe8ef', belly:'#f4fbff', fin:'#7fb6c9',
    minKg:0.2, maxKg:1.1, price:6, rarity:1, depth:0.25, hours:[5,19], fight:0.7,
    note:'Grandmother wrote: it follows the lantern shadow, never the bait.' },
  { id:'ember', name:'Ember Barb', latin:'bara kecil', color:'#e8834f', belly:'#ffd9a8', fin:'#b84a2b',
    minKg:0.3, maxKg:1.6, price:9, rarity:1, depth:0.4, hours:[6,20], fight:0.9,
    note:'Scales the colour of the stove coals at the ferry house.' },
  { id:'mangrove', name:'Mangrove Drifter', latin:'pengembara bakau', color:'#6fae7d', belly:'#d9ecc8', fin:'#3d7a52',
    minKg:0.5, maxKg:2.4, price:12, rarity:2, depth:0.5, hours:[5,21], fight:1.1,
    note:'Smells of rain on roots. The market aunties pay extra on Fridays.' },
  { id:'moon', name:'Moonscale', latin:'sisik bulan', color:'#a9b8e8', belly:'#eef1ff', fin:'#6d7fc4',
    minKg:0.4, maxKg:2.0, price:16, rarity:2, depth:0.55, hours:[17,24], fight:1.2,
    note:'Only rises when the moon stands opposite the lantern.' },
  { id:'catfish', name:'Old Ferryman Catfish', latin:'lele penyeberang', color:'#5b6b8c', belly:'#c9d2e4', fin:'#39465f',
    minKg:1.2, maxKg:5.5, price:18, rarity:2, depth:0.85, hours:[4,23], fight:1.7,
    note:'Whiskers like mooring rope. It has outlived three ferry boats.' },
  { id:'golden', name:'Golden Goby', latin:'gobi emas', color:'#e9c44a', belly:'#fff0b8', fin:'#b8862a',
    minKg:0.2, maxKg:0.9, price:26, rarity:3, depth:0.35, hours:[6,11], fight:1.0,
    note:'A wedding ring once came up in its belly, says the logbook. Twice.' },
  { id:'storm', name:'Storm Eel', latin:'belut badai', color:'#4f7fa8', belly:'#bfe0f2', fin:'#2c567a',
    minKg:0.8, maxKg:3.8, price:24, rarity:3, depth:0.7, hours:[12,24], fight:2.0, weather:'rain',
    note:'It bites hardest while rain drums the boat roof like fingers.' },
  { id:'lantern', name:'Lanternfish of 1897', latin:'ikan pelita', color:'#f2a541', belly:'#ffe6b0', fin:'#c46a1d',
    minKg:0.6, maxKg:2.8, price:42, rarity:4, depth:0.6, hours:[18,24], fight:1.8,
    note:'The year the first oil lamp crossed this river, this fish learned its light.' },
  { id:'tiger', name:'Tiger Perch', latin:'kakap harimau', color:'#d98a3d', belly:'#f7e3c2', fin:'#7a4a1f',
    minKg:1.0, maxKg:4.6, price:34, rarity:4, depth:0.65, hours:[5,10], fight:2.3,
    note:'Stripes like the shadow of the jetty posts at first light.' },
  { id:'ghost', name:'Ghost Koi of the Far Bank', latin:'koi hantu', color:'#e8e4da', belly:'#ffffff', fin:'#b8b0a0',
    minKg:0.9, maxKg:3.2, price:65, rarity:5, depth:0.75, hours:[19,24], fight:2.1,
    note:'Passengers swear it escorts the last ferry. Nobody has kept one.' },
  { id:'king', name:'River King', latin:'raja sungai', color:'#7a4fa3', belly:'#e3d4f5', fin:'#4c2f6e',
    minKg:3.0, maxKg:9.0, price:95, rarity:5, depth:0.95, hours:[4,24], fight:3.0,
    note:'Grandmother, page one: "If the line sings, let it sing. Then pull." ' },
  { id:'minnow', name:'Rice Minnow', latin:'wader beras', color:'#b8c9a3', belly:'#f0f4e2', fin:'#82966a',
    minKg:0.1, maxKg:0.5, price:3, rarity:1, depth:0.15, hours:[5,18], fight:0.5,
    note:'A handful feeds the cat. A bucket feeds the village cats.' },
];

const QUESTS = [
  { id:'q1', who:'Auntie Sari, market stall', want:'ember', count:2, reward:35,
    text:'Two Ember Barbs before the market bell, dear.' },
  { id:'q2', who:'Pak Darma, schoolteacher', want:'silver', count:3, reward:40,
    text:'Three Silver Ribbons for the children to draw.' },
  { id:'q3', who:'The night ferryman', want:'moon', count:1, reward:55,
    text:'One Moonscale, and I will tell you where the deep pool sleeps.' },
  { id:'q4', who:'Grandmother\'s logbook', want:'lantern', count:1, reward:120,
    text:'Page 47, underlined twice: bring home the Lanternfish.' },
  { id:'q5', who:'Wedding cook Lestari', want:'golden', count:1, reward:80,
    text:'A Golden Goby for the bride\'s table. No pressure.' },
];

const SHOP = [
  { id:'rod', name:'Bamboo rod, steam-bent', max:4, base:60,
    blurb:'Longer casts, gentler tension.' },
  { id:'line', name:'Braided line', max:4, base:50,
    blurb:'Survives fiercer runs.' },
  { id:'lantern', name:'Brighter pelita lantern', max:3, base:70,
    blurb:'Rare fish gather in stronger light.' },
  { id:'bait', name:'Fermented shrimp bait', max:3, base:40,
    blurb:'Bites come sooner, and bolder.' },
];

const WEATHER = [
  { id:'clear', label:'Clear', icon:'☀' },
  { id:'cloud', label:'Cloudy', icon:'☁' },
  { id:'rain', label:'Rain', icon:'🌧' },
  { id:'mist', label:'River mist', icon:'🌫' },
];
