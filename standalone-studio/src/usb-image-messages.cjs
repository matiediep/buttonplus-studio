'use strict';

// The same full-flash transport carries three different images. Both verification
// stages must name the operation that produced the image, regardless of its layout.
module.exports={
 install:{
  write:'Installing Button+ Studio · ⟦0⟧/⟦1⟧',
  check:'Verifying installation · ⟦0⟧/⟦1⟧',
  complete:'Verifying installation…',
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
