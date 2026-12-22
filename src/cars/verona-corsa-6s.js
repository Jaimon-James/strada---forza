// Verona Corsa 6S: Strada's original car for slot 0.
// Strada specified it in its own units (km/h at redline per gear, per-kg
// inertia, downforce in g per (m/s)², a body frequency scale). Those values
// are converted to SI here and derive back to exactly the original numbers;
// the conversions are listed in `estimated`.
import {WATTS_PER_HP,liftAreaFor,overallRatios,springRatesFor} from './derive.js'

const mass=1510,front=.421,redline=7850,radius=.352

export default {
  id:'verona-corsa-6s',slot:0,source:'strada',
  displayName:'Corsa 6S',make:'Verona',year:2025,description:'Twin-turbo flat six',
  paint:0,raceNumber:'24',cockpit:0,
  model:{packet:0,shell:0,hubOffset:.842,frontAxle:-1.202,rearAxle:1.338,
    // Two silencer outlets in each trapezoidal tip.
    exhaust:[[-.589,.207,2.258,.046],[-.499,.207,2.258,.046],[.499,.207,2.258,.046],[.589,.207,2.258,.046]]},
  dimensions:{wheelbase:2.54,nose:2.24,tail:2.274,width:.994*2},
  mass:{kg:mass,frontShare:front,cgHeight:.465,yawInertia:1.55*mass},
  engine:{
    type:'strada',power:518*WATTS_PER_HP,redline,torqueScale:.994,responseTime:.104,
    cylinders:6,layout:'flat',aspiration:'twin-turbo'
  },
  drivetrain:{
    // Overall ratios (engine to wheel); Verona gearboxes have no separate final drive.
    gearRatios:overallRatios(redline,radius,[72,113,159,204,248,283,318]),finalDrive:1,
    frontTorqueShare:.34,upshiftTime:.151
  },
  tyres:{
    front:{radius:.340},rear:{radius},
    grip:1.08,corneringStiffness:11.2,aquaplaningSpeed:33/3.6
  },
  suspension:{
    // Equal front and rear frequencies; no anti-roll bars gives the neutral
    // roll balance (each axle carries its own share of the weight).
    springRate:springRatesFor(1,mass,front),antiRollBar:{front:0,rear:0},bodyDamping:1
  },
  brakes:{
    frontBias:.604,
    heatCapacity:{front:4650,rear:4070},
    cooling:{skin:.148,link:237,duct:1,area:.082},
    fade:{soft:433,hot:698,loss:.49}
  },
  // The Corsa's rear wing extends with speed and tilts under braking.
  aero:{liftArea:liftAreaFor(.000143,mass),activeWing:true},
  steering:{maxAngle:.487},
  performance:{topSpeed:305/3.6},
  audio:{
    character:0,lag:10.4,turbo:.78,
    spacing:[1,1,1,1,1,1],
    gain:[1.085,.925,.996,1.076,1.074,.943],
    mountArm:[.825,.294,-.944,.916,.279,-1.094],
    runner:[.098,-.127,.022,.118,-.094,-.057],
    teeth:[13,17,21,24,27,30,33]
  },
  estimated:[
    'mass.yawInertia','drivetrain.gearRatios','drivetrain.finalDrive',
    'suspension.springRate','suspension.antiRollBar','aero.liftArea'
  ],
  reference:{}
}
