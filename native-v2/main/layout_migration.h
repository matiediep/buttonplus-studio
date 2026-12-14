#pragma once

#include "esp_partition.h"

esp_err_t layout_migration_commit(const esp_partition_t *running);
esp_err_t layout_migration_resume(const esp_partition_t *running);
