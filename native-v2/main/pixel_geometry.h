#pragma once

static inline int pixel_center_offset(unsigned outer, unsigned inner) {
    const int difference=(int)outer-(int)inner;
    return (difference-(difference<0))/2;
}

static inline unsigned pixel_scaled_dimension(unsigned size, unsigned numerator, unsigned denominator) {
    return (size*numerator+denominator/2)/denominator;
}

// Sample the source at the centre of each destination pixel, including for clipped images.
static inline unsigned pixel_sample(unsigned offset, unsigned source, unsigned destination) {
    return ((2*offset+1)*source)/(2*destination);
}
