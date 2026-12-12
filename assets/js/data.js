/* GoldenLink — demo data
   All hospitals, places, people and numbers below are illustrative.
   The evidence figures are from MoRTH, Road Accidents in India 2024. */
(function (GL) {
  'use strict';

  const hospitals = [
    {
      id: 'city',
      name: 'City Trauma Centre',
      shortName: 'City Trauma',
      area: 'Central · Anna Salai',
      x: 566,
      y: 112,
      trauma: true,
      level: 'Level I trauma centre',
      levelShort: 'Level I',
      bays: 6,
      baysFree: 2,
      teams: 2,
      team: 'Trauma Team Alpha',
      avgAccept: 42,
      phone: 'Ext. 1100',
      bloodBank: { 'O−': 14, 'O+': 22, 'A+': 11, 'A−': 4, 'B+': 9, 'B−': 3, 'AB+': 2, 'AB−': 1 },
      capacity: 'ED 78% · ICU 2 beds',
      colour: '#f2c14e'
    },
    {
      id: 'sunrise',
      name: 'Sunrise Multispeciality',
      shortName: 'Sunrise',
      area: 'North · Perambur',
      x: 268,
      y: 92,
      trauma: true,
      level: 'Level II trauma centre',
      levelShort: 'Level II',
      bays: 3,
      baysFree: 1,
      teams: 1,
      team: 'Trauma Team Bravo',
      avgAccept: 58,
      phone: 'Ext. 2204',
      bloodBank: { 'O−': 7, 'O+': 12, 'A+': 6, 'A−': 2, 'B+': 5, 'B−': 1, 'AB+': 1, 'AB−': 0 },
      capacity: 'ED 64% · ICU 1 bed',
      colour: '#68a8ff'
    },
    {
      id: 'district',
      name: 'District Hospital',
      shortName: 'District',
      area: 'West · NH-48 edge',
      x: 152,
      y: 332,
      trauma: true,
      level: 'Level II trauma centre',
      levelShort: 'Level II',
      bays: 2,
      baysFree: 1,
      teams: 1,
      team: 'Trauma Team Charlie',
      avgAccept: 76,
      phone: 'Ext. 3301',
      bloodBank: { 'O−': 3, 'O+': 8, 'A+': 4, 'A−': 1, 'B+': 3, 'B−': 0, 'AB+': 1, 'AB−': 0 },
      capacity: 'ED 82% · ICU full',
      colour: '#40d9ad'
    },
    {
      id: 'metro',
      name: 'Metro Care Clinic',
      shortName: 'Metro Care',
      area: 'East · Ring road',
      x: 468,
      y: 342,
      trauma: false,
      level: 'Clinic · no trauma unit',
      levelShort: 'Clinic',
      bays: 0,
      baysFree: 0,
      teams: 0,
      team: 'Not trauma-ready',
      avgAccept: null,
      phone: '—',
      bloodBank: { 'O−': 0, 'O+': 0, 'A+': 0, 'A−': 0, 'B+': 0, 'B−': 0, 'AB+': 0, 'AB−': 0 },
      capacity: 'Walk-in only',
      colour: '#8ca0b2'
    }
  ];

  const spots = [
    {
      id: 'west',
      name: 'Highway, west',
      short: 'Highway west',
      detail: 'NH-48 · 4-lane divided',
      x: 112,
      y: 210,
      context: 'Night · sparse traffic',
      landmark: '2 km past the lorry yard'
    },
    {
      id: 'north',
      name: 'City outskirt, north',
      short: 'North outskirt',
      detail: 'Perambur arterial road',
      x: 390,
      y: 152,
      context: 'Evening peak · market edge',
      landmark: 'Opposite the water tank'
    },
    {
      id: 'east',
      name: 'Ring road, east',
      short: 'Ring road east',
      detail: 'Signal junction · service lane',
      x: 612,
      y: 268,
      context: 'Late night · moderate traffic',
      landmark: 'Before the flyover ramp'
    }
  ];

  const bloodGroups = ['Unknown', 'O+', 'O−', 'A+', 'A−', 'B+', 'B−', 'AB+', 'AB−'];

  const presets = {
    rider: {
      key: 'rider',
      name: 'Lone rider',
      icon: 'bike',
      spot: 'west',
      blurb: 'One young rider, alone at night.',
      passengers: [
        { id: 'rider-1', name: 'Ravi, 22 · rider', bloodGroup: 'B+', notes: 'Penicillin allergy', travelling: true, triage: '' }
      ]
    },
    family: {
      key: 'family',
      name: 'Car family',
      icon: 'car',
      spot: 'east',
      blurb: 'Four people, three generations.',
      passengers: [
        { id: 'family-1', name: 'Meera, 38 · driver', bloodGroup: 'O+', notes: 'Takes blood thinners', travelling: true, triage: '' },
        { id: 'family-2', name: 'Arjun, 41 · front seat', bloodGroup: 'A+', notes: 'Diabetes, insulin', travelling: true, triage: '' },
        { id: 'family-3', name: 'Anaya, 7 · back seat', bloodGroup: 'B+', notes: 'Peanut allergy, asthma', travelling: true, triage: '' },
        { id: 'family-4', name: 'Grandpa, 70 · back seat', bloodGroup: 'AB+', notes: 'Heart stent, aspirin', travelling: true, triage: '' }
      ]
    },
    walker: {
      key: 'walker',
      name: 'Unknown pedestrian',
      icon: 'person',
      spot: 'north',
      blurb: 'No ID. No one who knows him.',
      passengers: [
        { id: 'walker-1', name: 'Unknown man, about 50', bloodGroup: 'Unknown', notes: 'Bystander report · no medical ID', travelling: true, triage: '' }
      ]
    }
  };

  const defaultProfile = {
    id: 'GL-7F3A-22',
    name: 'Ravi Kumar',
    age: 22,
    sex: 'Male',
    bloodGroup: 'B+',
    phone: '+91 98400 55221',
    allergies: 'Penicillin',
    medications: 'None',
    conditions: 'None',
    notes: 'Two-wheeler rider. Wears a full-face helmet. Speaks Tamil and English.',
    contacts: [
      { id: 'c1', name: 'Lakshmi Kumar', relation: 'Mother', phone: '+91 98400 12345' },
      { id: 'c2', name: 'Karthik Kumar', relation: 'Brother', phone: '+91 98840 77120' }
    ],
    consent: true,
    shareBystander: true,
    organDonor: true,
    updatedAt: null
  };

  const evidence = {
    year: 2024,
    deaths: 177175,
    perDay: 485,
    perHour: 20,
    highwayShare: 36.6,
    highwayLength: 2.1,
    source: 'MoRTH, Road Accidents in India 2024',
    sourceNote: 'Figures follow the ministry report as cited in press and secondary summaries. The demo is a design concept; it has not been clinically validated.'
  };

  const roadUsers = [
    {
      key: 'rider',
      label: 'Two-wheeler riders',
      value: 46.2,
      icon: 'bike',
      headline: 'Nearly half of everyone who died.',
      detail: '46.2% of road deaths were riders or pillion passengers. A helmet protects the head, but it cannot call for help. That is the gap a crash sensor fills.',
      scenario: 'west'
    },
    {
      key: 'walker',
      label: 'Pedestrians',
      value: 20.6,
      icon: 'person',
      headline: 'One in five had no vehicle at all.',
      detail: 'Pedestrians often arrive without a phone, an ID or someone who knows their medical history. A bystander report creates a usable record in under a minute.',
      scenario: 'north'
    },
    {
      key: 'family',
      label: 'Cars, taxis, vans, LMV',
      value: 12.4,
      icon: 'car',
      headline: 'Whole families, one moment.',
      detail: 'When several people are hurt at once, a hospital needs to know how many are coming and what each one needs before the ambulance doors open.',
      scenario: 'east'
    },
    {
      key: 'others',
      label: 'All other road users',
      value: 20.8,
      icon: 'users',
      headline: 'The rest of the road.',
      detail: 'Cyclists, bus passengers, goods vehicles and others make up the remaining fifth. A consent-based card can speak for any of them.',
      scenario: null
    }
  ];

  const steps = [
    {
      number: '01',
      icon: 'id',
      title: 'Save your card',
      text: 'Blood group, allergies, medicines and two people to call. Two minutes, one time, with clear consent.'
    },
    {
      number: '02',
      icon: 'broadcast',
      title: 'Crash detected',
      text: 'Phone sensors, a plunge alert on a bike, or a bystander scanning a QR tag. A 20-second cancel window prevents false alarms.'
    },
    {
      number: '03',
      icon: 'send',
      title: 'Alert carries the facts',
      text: 'A map pin, number of people and the medical card reach the nearest trauma-ready hospital at once.'
    },
    {
      number: '04',
      icon: 'hospital',
      title: 'A hospital says yes',
      text: 'Accept, or the alert automatically moves to the next hospital. A human on the other side is always the final check.'
    }
  ];

  const delays = [
    { title: 'Nobody notices', step: 2, icon: 'eye', text: 'A crash sensor or a bystander QR raises the alert.' },
    { title: 'Place unclear', step: 3, icon: 'pin', text: 'A map location is sent with the alert, not described over a call.' },
    { title: 'Victim cannot speak', step: 1, icon: 'person', text: 'The saved medical card speaks for them.' },
    { title: 'Hospital unprepared', step: 4, icon: 'hospital', text: 'A hospital accepts before the ambulance arrives.' },
    { title: 'No one to call', step: 1, icon: 'users', text: 'Two emergency contacts are attached to the alert.' }
  ];

  const novelty = [
    { label: 'Location', manual: 'Described over a call', golden: 'Exact map pin' },
    { label: 'Medical history', manual: 'Often unknown', golden: 'Sent ahead with consent' },
    { label: 'No response', manual: 'Call again', golden: 'Auto-passes to the next hospital' },
    { label: 'Hospital handshake', manual: 'No confirmation', golden: 'Named human accepts' },
    { label: 'Unknown victim', manual: 'Nothing to go on', golden: 'Bystander report + QR tag' }
  ];

  const evidenceGroups = [
    { label: 'Road deaths in India · 2024', value: 177175, sub: '≈ 485 families every day', icon: 'heart' },
    { label: 'Lives lost every hour', value: 20, sub: 'roughly one every three minutes', icon: 'clock' },
    { label: 'Deaths on National Highways', value: 36.6, suffix: '%', decimals: 1, sub: 'on about 2.1% of road length', icon: 'route' }
  ];

  const roadmap = [
    {
      phase: 'Month 1',
      title: 'Build the link',
      text: 'Registration, the medical card, the alert handshake and the hospital console. Drills with sample data until the flow is boringly reliable.',
      status: 'Build',
      icon: 'clipboard'
    },
    {
      phase: 'Month 2',
      title: 'Break it on purpose',
      text: 'Mock crashes on a campus road. Measure time-to-alert and time-to-acceptance against a normal phone call. Publish the median and every failure.',
      status: 'Test',
      icon: 'target'
    },
    {
      phase: 'Months 3–6',
      title: 'One road, one hospital',
      text: 'A single stretch with one partner hospital and one ambulance crew. Learn what breaks before asking the state to scale it.',
      status: 'Pilot',
      icon: 'route'
    }
  ];

  const costs = {
    software: 10000,
    stickerMin: 10,
    stickerMax: 30,
    sensorMin: 2010,
    sensorMax: 3530,
    note: 'Team estimates, not quotes. Calls and data plans are extra.'
  };

  const bystanderAgeGroups = ['Child', 'Teen', 'Adult', 'Elderly'];

  const sampleDrills = [
    { id: 'sample-1', sample: true, at: Date.now() - 1000 * 60 * 60 * 20, hospital: 'sunrise', trigger: 'Crash sensor', spot: 'north', crashToAlert: 41, alertToAccept: 52, passengers: 4, level: 'AMBER' },
    { id: 'sample-2', sample: true, at: Date.now() - 1000 * 60 * 60 * 44, hospital: 'district', trigger: 'Crash sensor', spot: 'west', crashToAlert: 28, alertToAccept: 88, passengers: 1, level: 'RED' },
    { id: 'sample-3', sample: true, at: Date.now() - 1000 * 60 * 60 * 70, hospital: 'city', trigger: 'Crash sensor', spot: 'east', crashToAlert: 55, alertToAccept: 71, passengers: 4, level: 'AMBER' },
    { id: 'sample-4', sample: true, at: Date.now() - 1000 * 60 * 60 * 98, hospital: 'sunrise', trigger: 'Bystander report', spot: 'north', crashToAlert: 63, alertToAccept: 46, passengers: 1, level: 'RED' },
    { id: 'sample-5', sample: true, at: Date.now() - 1000 * 60 * 60 * 121, hospital: 'city', trigger: 'Crash sensor', spot: 'east', crashToAlert: 36, alertToAccept: 109, passengers: 4, level: 'RED' }
  ];

  GL.data = {
    hospitals,
    spots,
    bloodGroups,
    presets,
    defaultProfile,
    evidence,
    evidenceGroups,
    roadUsers,
    steps,
    delays,
    novelty,
    roadmap,
    costs,
    bystanderAgeGroups,
    sampleDrills,
    kmPerPixel: 0.024,
    hospitalById: (id) => hospitals.find((h) => h.id === id) || hospitals[0],
    spotById: (id) => spots.find((s) => s.id === id) || spots[0],
    distance(a, b) {
      return Math.hypot(a.x - b.x, a.y - b.y);
    },
    routeFor(spot, hospital) {
      const dx = hospital.x - spot.x;
      const dy = hospital.y - spot.y;
      const dist = Math.hypot(dx, dy);
      const bend = Math.min(90, dist * 0.22);
      const mx = (spot.x + hospital.x) / 2;
      const my = (spot.y + hospital.y) / 2;
      const nx = -dy / (dist || 1);
      const ny = dx / (dist || 1);
      return {
        d: `M ${spot.x} ${spot.y} Q ${mx + nx * bend} ${my + ny * bend} ${hospital.x} ${hospital.y}`,
        dist
      };
    },
    strokePoint(x1, y1, cx, cy, x2, y2, t) {
      const mt = 1 - t;
      return {
        x: mt * mt * x1 + 2 * mt * t * cx + t * t * x2,
        y: mt * mt * y1 + 2 * mt * t * cy + t * t * y2
      };
    },
    etaMinutes(spot, hospital) {
      const km = GL.data.distance(spot, hospital) * GL.data.kmPerPixel;
      return Math.max(4, Math.round(2.5 + (km / 38) * 60));
    },
    kmBetween(spot, hospital) {
      return Math.round(GL.data.distance(spot, hospital) * GL.data.kmPerPixel * 10) / 10;
    }
  };
})(window.GL = window.GL || {});
