'use strict';

// The same full-flash transport carries three different images. Both verification
// stages must name the operation that produced the image, regardless of its layout.
module.exports={
 install:{
  prepare:'Step 1 of 5 — Preparing panel memory',
  write:'Step 2 of 5 — Uploading Button+ Studio firmware · ⟦0⟧%',
  complete:'Step 3 of 5 — Verifying firmware',
  restart:'Step 4 of 5 — Restarting the panel',
  wifi:'Step 5 of 5 — Setting up Wi-Fi and connecting',
  detect:'Step 5 of 5 — Detecting the panel over USB',
  targets:{
   homey:'Step 5 of 5 — Preparing the panel for Homey',
   'home-assistant':'Step 5 of 5 — Pairing the panel with Home Assistant',
   hue:'Step 5 of 5 — Pairing the panel with Philips Hue',
   desktop:'Step 5 of 5 — Installing the starter design',
  },
  failed:'The installation could not be verified.',
  invalid:'Invalid installation plan.'
 },
 restore:{
  write:'Restoring original firmware · ⟦0⟧/⟦1⟧',
  check:'Verifying original firmware · ⟦0⟧/⟦1⟧',
  complete:'Verifying restored original firmware…',
  failed:'The restored original firmware could not be verified.',
  invalid:'Invalid original firmware recovery plan.'
 },
 snapshot:{
  write:'Restoring panel backup · ⟦0⟧/⟦1⟧',
  check:'Verifying panel backup · ⟦0⟧/⟦1⟧',
  complete:'Verifying the complete panel backup…',
  failed:'The restored panel backup could not be verified.',
  invalid:'Invalid full panel backup plan.'
 }
};
