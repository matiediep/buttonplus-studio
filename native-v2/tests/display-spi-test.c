#include "display_spi_test.h"

#include <assert.h>

int main(void) {
    assert(display_spi_test_step_hz(20000, false) == 16000000);
    assert(display_spi_test_step_hz(16000, false) == 16000000);
    assert(display_spi_test_step_hz(16000, true) == 20000000);
    assert(display_spi_test_step_hz(20000, true) == 26666666);
    assert(display_spi_test_step_hz(26666, true) == 40000000);
    assert(display_spi_test_step_hz(40000, true) == 40000000);
    assert(display_spi_test_step_hz(40000, false) == 26666666);
    assert(display_spi_test_step_hz(26666, false) == 20000000);
    assert(display_spi_test_step_hz(10000, true) == 0);
    assert(display_spi_test_step_hz(0, false) == 0);
}
