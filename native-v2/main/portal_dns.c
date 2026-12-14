#include "portal_dns.h"

#include <stdint.h>
#include <string.h>
#include <unistd.h>
#include "lwip/sockets.h"

enum { DNS_HEADER = 12, DNS_UDP_LIMIT = 512, DNS_ANSWER_SIZE = 16 };
static int dns_socket = -1;
static uint32_t ap_address, ap_mask;

static size_t dns_reply(uint8_t *packet, size_t length, uint32_t address) {
    if (length < DNS_HEADER || (packet[2] & 0xf8) != 0 ||
            packet[4] != 0 || packet[5] != 1)
        return 0;

    // An ordinary query uses one uncompressed name. Discard optional EDNS
    // records and keep just the original question and transaction ID.
    size_t pos = DNS_HEADER;
    while (pos < length && packet[pos] != 0) {
        size_t label = packet[pos++];
        if (label > 63 || label > length - pos) return 0;
        pos += label;
    }
    if (pos >= length || pos - DNS_HEADER >= 255 || length - pos < 5) return 0;
    ++pos;
    const bool answer_a = packet[pos] == 0 && packet[pos + 1] == 1 &&
                          packet[pos + 2] == 0 && packet[pos + 3] == 1;
    pos += 4;

    packet[2] = 0x84 | (packet[2] & 1); // Response, authoritative, preserve RD.
    packet[3] = 0;
    memset(packet + 6, 0, 6);
    if (!answer_a) return pos; // AAAA and other types receive no data.

    packet[7] = 1;
    const uint8_t answer[] = {
        0xc0, DNS_HEADER, 0, 1, 0, 1, // Question name, A, IN.
        0, 0, 0, 0, 0, 4,            // TTL zero and four address bytes.
    };
    memcpy(packet + pos, answer, sizeof(answer));
    memcpy(packet + pos + sizeof(answer), &address, sizeof(address));
    return pos + DNS_ANSWER_SIZE;
}

esp_err_t portal_dns_start(esp_netif_t *ap) {
    esp_netif_ip_info_t ip;
    struct ifreq iface = {0};
    if (!esp_netif_is_netif_up(ap) || esp_netif_get_ip_info(ap, &ip) != ESP_OK ||
            esp_netif_get_netif_impl_name(ap, iface.ifr_name) != ESP_OK)
        return ESP_ERR_INVALID_STATE;

    int fd = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
    if (fd < 0) return ESP_FAIL;
    const struct sockaddr_in local = {
        .sin_family = AF_INET, .sin_port = htons(53), .sin_addr.s_addr = ip.ip.addr,
    };
    if (setsockopt(fd, SOL_SOCKET, SO_BINDTODEVICE, &iface, sizeof(iface)) != 0 ||
            bind(fd, (const struct sockaddr *)&local, sizeof(local)) != 0) {
        close(fd);
        return ESP_FAIL;
    }
    dns_socket = fd;
    ap_address = ip.ip.addr;
    ap_mask = ip.netmask.addr;
    return ESP_OK;
}

void portal_dns_poll(void) {
    if (dns_socket < 0) return;
    uint8_t packet[DNS_UDP_LIMIT + DNS_ANSWER_SIZE];
    // Bound work in the supervisor so DNS cannot starve local button handling.
    for (unsigned i = 0; i < 4; ++i) {
        struct sockaddr_in peer;
        socklen_t size = sizeof(peer);
        int length = recvfrom(dns_socket, packet, DNS_UDP_LIMIT, MSG_DONTWAIT,
                              (struct sockaddr *)&peer, &size);
        if (length <= 0) return;
        if ((peer.sin_addr.s_addr & ap_mask) != (ap_address & ap_mask)) continue;
        size_t reply_length = dns_reply(packet, length, ap_address);
        if (reply_length)
            sendto(dns_socket, packet, reply_length, MSG_DONTWAIT,
                   (const struct sockaddr *)&peer, size);
    }
}

void portal_dns_stop(void) {
    if (dns_socket >= 0) close(dns_socket);
    dns_socket = -1;
}
