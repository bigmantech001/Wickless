/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/wickless.json`.
 */
export type Wickless = {
  "address": "AR1hu1Kswg8EconWhFgpR6CZzSRUMrb8hWqZ7yiR1tWH",
  "metadata": {
    "name": "wickless",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "Wickless — Soft-Liquidation Continuous Band Perpetuals on Solana"
  },
  "instructions": [
    {
      "name": "closePosition",
      "docs": [
        "Settle remaining PnL and return equity USDC directly to position owner."
      ],
      "discriminator": [
        123,
        134,
        81,
        0,
        49,
        68,
        98,
        98
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  119,
                  105,
                  99,
                  107,
                  108,
                  101,
                  115,
                  115,
                  95,
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.symbol",
                "account": "perpMarket"
              }
            ]
          }
        },
        {
          "name": "vault",
          "writable": true
        },
        {
          "name": "ownerCollateral",
          "writable": true
        },
        {
          "name": "position",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  119,
                  105,
                  99,
                  107,
                  108,
                  101,
                  115,
                  115,
                  95,
                  112,
                  111,
                  115,
                  105,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "owner"
              },
              {
                "kind": "account",
                "path": "position.position_id",
                "account": "bandPosition"
              }
            ]
          }
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": []
    },
    {
      "name": "depositLp",
      "docs": [
        "Add LP capital; shares are minted at the pool's value at mark."
      ],
      "discriminator": [
        83,
        107,
        16,
        26,
        26,
        20,
        130,
        56
      ],
      "accounts": [
        {
          "name": "provider",
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  119,
                  105,
                  99,
                  107,
                  108,
                  101,
                  115,
                  115,
                  95,
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  119,
                  105,
                  99,
                  107,
                  108,
                  101,
                  115,
                  115,
                  95,
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.symbol",
                "account": "perpMarket"
              }
            ]
          }
        },
        {
          "name": "lpPosition",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  119,
                  105,
                  99,
                  107,
                  108,
                  101,
                  115,
                  115,
                  95,
                  108,
                  112
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "provider"
              }
            ]
          }
        },
        {
          "name": "vault",
          "writable": true
        },
        {
          "name": "providerCollateral",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "amountUsdc",
          "type": "u64"
        },
        {
          "name": "minSharesOut",
          "type": "u64"
        }
      ]
    },
    {
      "name": "initializeConfig",
      "docs": [
        "One-time setup by the program's upgrade authority: admin key and collateral mint."
      ],
      "discriminator": [
        208,
        127,
        21,
        1,
        194,
        190,
        196,
        70
      ],
      "accounts": [
        {
          "name": "upgradeAuthority",
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  119,
                  105,
                  99,
                  107,
                  108,
                  101,
                  115,
                  115,
                  95,
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "collateralMint"
        },
        {
          "name": "program",
          "address": "AR1hu1Kswg8EconWhFgpR6CZzSRUMrb8hWqZ7yiR1tWH"
        },
        {
          "name": "programData"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "admin",
          "type": "pubkey"
        }
      ]
    },
    {
      "name": "initializeMarket",
      "docs": [
        "Admin: create a market with its vault and LP pool, seeded with LP capital."
      ],
      "discriminator": [
        35,
        35,
        189,
        193,
        155,
        48,
        170,
        203
      ],
      "accounts": [
        {
          "name": "admin",
          "writable": true,
          "signer": true,
          "relations": [
            "config"
          ]
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  119,
                  105,
                  99,
                  107,
                  108,
                  101,
                  115,
                  115,
                  95,
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  119,
                  105,
                  99,
                  107,
                  108,
                  101,
                  115,
                  115,
                  95,
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "arg",
                "path": "params.symbol"
              }
            ]
          }
        },
        {
          "name": "collateralMint",
          "relations": [
            "config"
          ]
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  119,
                  105,
                  99,
                  107,
                  108,
                  101,
                  115,
                  115,
                  95,
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "adminCollateral",
          "writable": true
        },
        {
          "name": "adminLpPosition",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  119,
                  105,
                  99,
                  107,
                  108,
                  101,
                  115,
                  115,
                  95,
                  108,
                  112
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "admin"
              }
            ]
          }
        },
        {
          "name": "oracle",
          "docs": [
            "id in the handler. Manual markets: ignored."
          ]
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": [
        {
          "name": "params",
          "type": {
            "defined": {
              "name": "initializeMarketParams"
            }
          }
        }
      ]
    },
    {
      "name": "openBandPosition",
      "docs": [
        "Open a leveraged position protected by a continuous [band_low, band_high] soft-liquidation ramp."
      ],
      "discriminator": [
        19,
        95,
        236,
        132,
        109,
        18,
        235,
        242
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  119,
                  105,
                  99,
                  107,
                  108,
                  101,
                  115,
                  115,
                  95,
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  119,
                  105,
                  99,
                  107,
                  108,
                  101,
                  115,
                  115,
                  95,
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.symbol",
                "account": "perpMarket"
              }
            ]
          }
        },
        {
          "name": "vault",
          "writable": true
        },
        {
          "name": "ownerCollateral",
          "writable": true
        },
        {
          "name": "position",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  119,
                  105,
                  99,
                  107,
                  108,
                  101,
                  115,
                  115,
                  95,
                  112,
                  111,
                  115,
                  105,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "owner"
              },
              {
                "kind": "arg",
                "path": "positionId"
              }
            ]
          }
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": [
        {
          "name": "positionId",
          "type": "u64"
        },
        {
          "name": "collateralUsdc",
          "type": "u64"
        },
        {
          "name": "maxBaseQty",
          "type": "u64"
        },
        {
          "name": "isLong",
          "type": "bool"
        },
        {
          "name": "bandLow",
          "type": "u64"
        },
        {
          "name": "bandHigh",
          "type": "u64"
        },
        {
          "name": "priceLimit",
          "type": "u64"
        }
      ]
    },
    {
      "name": "rebalanceBand",
      "docs": [
        "Permissionless keeper crank: adjusts active exposure along [band_low, band_high] as price moves."
      ],
      "discriminator": [
        62,
        172,
        80,
        130,
        59,
        141,
        185,
        104
      ],
      "accounts": [
        {
          "name": "keeper",
          "signer": true
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  119,
                  105,
                  99,
                  107,
                  108,
                  101,
                  115,
                  115,
                  95,
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.symbol",
                "account": "perpMarket"
              }
            ]
          }
        },
        {
          "name": "position",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  119,
                  105,
                  99,
                  107,
                  108,
                  101,
                  115,
                  115,
                  95,
                  112,
                  111,
                  115,
                  105,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "position.owner",
                "account": "bandPosition"
              },
              {
                "kind": "account",
                "path": "position.position_id",
                "account": "bandPosition"
              }
            ]
          }
        }
      ],
      "args": []
    },
    {
      "name": "setAdmin",
      "docs": [
        "Admin: hand the admin role to a new key (both sign)."
      ],
      "discriminator": [
        251,
        163,
        0,
        52,
        91,
        194,
        187,
        92
      ],
      "accounts": [
        {
          "name": "admin",
          "signer": true,
          "relations": [
            "config"
          ]
        },
        {
          "name": "newAdmin",
          "signer": true
        },
        {
          "name": "config",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  119,
                  105,
                  99,
                  107,
                  108,
                  101,
                  115,
                  115,
                  95,
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        }
      ],
      "args": []
    },
    {
      "name": "setPaused",
      "docs": [
        "Admin: pause or resume new positions and LP deposits protocol-wide."
      ],
      "discriminator": [
        91,
        60,
        125,
        192,
        176,
        225,
        166,
        218
      ],
      "accounts": [
        {
          "name": "admin",
          "signer": true,
          "relations": [
            "config"
          ]
        },
        {
          "name": "config",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  119,
                  105,
                  99,
                  107,
                  108,
                  101,
                  115,
                  115,
                  95,
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "paused",
          "type": "bool"
        }
      ]
    },
    {
      "name": "settleEmptyPosition",
      "docs": [
        "Permissionless: settle a position with no equity left so its collateral reaches LPs."
      ],
      "discriminator": [
        199,
        199,
        6,
        6,
        172,
        92,
        219,
        153
      ],
      "accounts": [
        {
          "name": "keeper",
          "signer": true
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  119,
                  105,
                  99,
                  107,
                  108,
                  101,
                  115,
                  115,
                  95,
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.symbol",
                "account": "perpMarket"
              }
            ]
          }
        },
        {
          "name": "position",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  119,
                  105,
                  99,
                  107,
                  108,
                  101,
                  115,
                  115,
                  95,
                  112,
                  111,
                  115,
                  105,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "position.owner",
                "account": "bandPosition"
              },
              {
                "kind": "account",
                "path": "position.position_id",
                "account": "bandPosition"
              }
            ]
          }
        }
      ],
      "args": []
    },
    {
      "name": "syncPrice",
      "docs": [
        "Permissionless: copy a newer Pyth price into the market."
      ],
      "discriminator": [
        172,
        79,
        250,
        124,
        3,
        6,
        12,
        32
      ],
      "accounts": [
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  119,
                  105,
                  99,
                  107,
                  108,
                  101,
                  115,
                  115,
                  95,
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.symbol",
                "account": "perpMarket"
              }
            ]
          }
        },
        {
          "name": "oracle"
        }
      ],
      "args": []
    },
    {
      "name": "updateMarket",
      "docs": [
        "Admin: tune a market's fees, leverage, caps, oracle tolerances or pause it."
      ],
      "discriminator": [
        153,
        39,
        2,
        197,
        179,
        50,
        199,
        217
      ],
      "accounts": [
        {
          "name": "admin",
          "signer": true,
          "relations": [
            "config"
          ]
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  119,
                  105,
                  99,
                  107,
                  108,
                  101,
                  115,
                  115,
                  95,
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  119,
                  105,
                  99,
                  107,
                  108,
                  101,
                  115,
                  115,
                  95,
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.symbol",
                "account": "perpMarket"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "params",
          "type": {
            "defined": {
              "name": "updateMarketParams"
            }
          }
        }
      ]
    },
    {
      "name": "updateOraclePrice",
      "docs": [
        "Admin, manual-oracle builds only: set the mark price of a manual market."
      ],
      "discriminator": [
        14,
        35,
        163,
        150,
        65,
        116,
        149,
        154
      ],
      "accounts": [
        {
          "name": "admin",
          "signer": true,
          "relations": [
            "config"
          ]
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  119,
                  105,
                  99,
                  107,
                  108,
                  101,
                  115,
                  115,
                  95,
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  119,
                  105,
                  99,
                  107,
                  108,
                  101,
                  115,
                  115,
                  95,
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.symbol",
                "account": "perpMarket"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "newPrice",
          "type": "u64"
        }
      ]
    },
    {
      "name": "withdrawLp",
      "docs": [
        "Burn LP shares for their value, subject to the open-interest reserve."
      ],
      "discriminator": [
        225,
        221,
        45,
        211,
        49,
        60,
        51,
        163
      ],
      "accounts": [
        {
          "name": "provider",
          "writable": true,
          "signer": true
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  119,
                  105,
                  99,
                  107,
                  108,
                  101,
                  115,
                  115,
                  95,
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.symbol",
                "account": "perpMarket"
              }
            ]
          }
        },
        {
          "name": "lpPosition",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  119,
                  105,
                  99,
                  107,
                  108,
                  101,
                  115,
                  115,
                  95,
                  108,
                  112
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "provider"
              }
            ]
          }
        },
        {
          "name": "vault",
          "writable": true
        },
        {
          "name": "providerCollateral",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": [
        {
          "name": "shares",
          "type": "u64"
        },
        {
          "name": "minAmountOut",
          "type": "u64"
        }
      ]
    }
  ],
  "accounts": [
    {
      "name": "bandPosition",
      "discriminator": [
        239,
        167,
        241,
        119,
        107,
        77,
        110,
        42
      ]
    },
    {
      "name": "lpPosition",
      "discriminator": [
        105,
        241,
        37,
        200,
        224,
        2,
        252,
        90
      ]
    },
    {
      "name": "perpMarket",
      "discriminator": [
        10,
        223,
        12,
        44,
        107,
        245,
        55,
        247
      ]
    },
    {
      "name": "protocolConfig",
      "discriminator": [
        207,
        91,
        250,
        28,
        152,
        179,
        215,
        209
      ]
    }
  ],
  "events": [
    {
      "name": "bandRebalanced",
      "discriminator": [
        169,
        157,
        205,
        231,
        28,
        210,
        247,
        160
      ]
    },
    {
      "name": "configUpdated",
      "discriminator": [
        40,
        241,
        230,
        122,
        11,
        19,
        198,
        194
      ]
    },
    {
      "name": "lpDeposited",
      "discriminator": [
        85,
        211,
        184,
        159,
        176,
        224,
        28,
        72
      ]
    },
    {
      "name": "lpWithdrawn",
      "discriminator": [
        188,
        10,
        43,
        60,
        223,
        238,
        51,
        153
      ]
    },
    {
      "name": "marketUpdated",
      "discriminator": [
        170,
        51,
        74,
        147,
        116,
        168,
        217,
        251
      ]
    },
    {
      "name": "positionClosed",
      "discriminator": [
        157,
        163,
        227,
        228,
        13,
        97,
        138,
        121
      ]
    },
    {
      "name": "positionOpened",
      "discriminator": [
        237,
        175,
        243,
        230,
        147,
        117,
        101,
        121
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "mathOverflow",
      "msg": "Math overflow"
    },
    {
      "code": 6001,
      "name": "zeroAmount",
      "msg": "Amount must be greater than zero"
    },
    {
      "code": 6002,
      "name": "symbolTooLong",
      "msg": "Symbol must be 1-16 bytes"
    },
    {
      "code": 6003,
      "name": "invalidPrice",
      "msg": "Invalid oracle or mark price"
    },
    {
      "code": 6004,
      "name": "invalidBandBounds",
      "msg": "Band bounds invalid for position direction"
    },
    {
      "code": 6005,
      "name": "bandSolvencyExceeded",
      "msg": "Band worst-case crash loss exceeds 92% collateral buffer — tighten band or reduce leverage"
    },
    {
      "code": 6006,
      "name": "maxLeverageExceeded",
      "msg": "Leverage exceeds market maximum"
    },
    {
      "code": 6007,
      "name": "positionClosed",
      "msg": "Position is already closed"
    },
    {
      "code": 6008,
      "name": "unauthorized",
      "msg": "Unauthorized caller"
    },
    {
      "code": 6009,
      "name": "insufficientVaultLiquidity",
      "msg": "Insufficient vault liquidity for payout"
    },
    {
      "code": 6010,
      "name": "rebalanceNotNeeded",
      "msg": "No rebalance needed at current price"
    },
    {
      "code": 6011,
      "name": "insufficientShares",
      "msg": "Not enough LP shares"
    },
    {
      "code": 6012,
      "name": "lpReserveBreached",
      "msg": "Withdrawal would leave LP capital below the open-interest reserve"
    },
    {
      "code": 6013,
      "name": "lpPoolInsolvent",
      "msg": "LP pool has outstanding shares but no value"
    },
    {
      "code": 6014,
      "name": "protocolPaused",
      "msg": "Protocol is paused for new positions and deposits"
    },
    {
      "code": 6015,
      "name": "marketPaused",
      "msg": "Market is paused for new positions and deposits"
    },
    {
      "code": 6016,
      "name": "stalePrice",
      "msg": "Oracle price is too old; refresh it before trading"
    },
    {
      "code": 6017,
      "name": "oracleMismatch",
      "msg": "Oracle account does not match this market"
    },
    {
      "code": 6018,
      "name": "oracleInvalid",
      "msg": "Oracle account data is invalid"
    },
    {
      "code": 6019,
      "name": "oracleNotVerified",
      "msg": "Oracle update is not fully verified"
    },
    {
      "code": 6020,
      "name": "oracleConfidenceTooWide",
      "msg": "Oracle confidence interval is too wide"
    },
    {
      "code": 6021,
      "name": "manualOracleDisabled",
      "msg": "This build does not allow admin-set prices"
    },
    {
      "code": 6022,
      "name": "invalidMarketParams",
      "msg": "Market parameters are out of bounds"
    },
    {
      "code": 6023,
      "name": "invalidCollateralMint",
      "msg": "Collateral mint must be the protocol's 6-decimal collateral token"
    },
    {
      "code": 6024,
      "name": "positionTooLarge",
      "msg": "Position exceeds the market's maximum size"
    },
    {
      "code": 6025,
      "name": "openInterestCapExceeded",
      "msg": "Not enough LP capital to back this much open interest"
    },
    {
      "code": 6026,
      "name": "lpCapExceeded",
      "msg": "Deposit would exceed the LP vault cap"
    },
    {
      "code": 6027,
      "name": "priceLimitExceeded",
      "msg": "Mark price moved past your price limit"
    },
    {
      "code": 6028,
      "name": "slippageExceeded",
      "msg": "Result is below your minimum"
    },
    {
      "code": 6029,
      "name": "bandTooNarrow",
      "msg": "Band is narrower than the 0.5% minimum width"
    },
    {
      "code": 6030,
      "name": "positionNotEmpty",
      "msg": "Position still has equity; only its owner can close it"
    }
  ],
  "types": [
    {
      "name": "bandPosition",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "positionId",
            "type": "u64"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "isLong",
            "type": "bool"
          },
          {
            "name": "collateralDeposited",
            "type": "u64"
          },
          {
            "name": "equity",
            "docs": [
              "Equity at the last settlement while open; the final payout once closed."
            ],
            "type": "u64"
          },
          {
            "name": "maxBaseQty",
            "docs": [
              "Target full base qty when mark price is outside protection band (w = 100%)."
            ],
            "type": "u64"
          },
          {
            "name": "activeBaseQty",
            "docs": [
              "Current active base qty after soft-band scaling."
            ],
            "type": "u64"
          },
          {
            "name": "entryPrice",
            "type": "u64"
          },
          {
            "name": "lastMarkPrice",
            "type": "u64"
          },
          {
            "name": "bandLow",
            "type": "u64"
          },
          {
            "name": "bandHigh",
            "type": "u64"
          },
          {
            "name": "minWeightBpsSeen",
            "docs": [
              "Deepest exposure weight dipped to inside soft band (0..=10_000 bps)."
            ],
            "type": "u16"
          },
          {
            "name": "rebalanceFeesPaid",
            "type": "u64"
          },
          {
            "name": "takerFeesPaid",
            "type": "u64"
          },
          {
            "name": "rebalanceTicks",
            "type": "u32"
          },
          {
            "name": "openedAt",
            "type": "i64"
          },
          {
            "name": "closedAt",
            "type": "i64"
          },
          {
            "name": "isOpen",
            "type": "bool"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "bandRebalanced",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "position",
            "type": "pubkey"
          },
          {
            "name": "markPrice",
            "type": "u64"
          },
          {
            "name": "prevBaseQty",
            "type": "u64"
          },
          {
            "name": "newBaseQty",
            "type": "u64"
          },
          {
            "name": "newWeightBps",
            "type": "u16"
          },
          {
            "name": "equityAfter",
            "type": "u64"
          },
          {
            "name": "feePaid",
            "type": "u64"
          },
          {
            "name": "wickSaved",
            "type": "bool"
          }
        ]
      }
    },
    {
      "name": "configUpdated",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "admin",
            "type": "pubkey"
          },
          {
            "name": "paused",
            "type": "bool"
          }
        ]
      }
    },
    {
      "name": "initializeMarketParams",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "symbol",
            "type": "string"
          },
          {
            "name": "oracleSource",
            "type": {
              "defined": {
                "name": "oracleSource"
              }
            }
          },
          {
            "name": "pythFeedId",
            "docs": [
              "Pyth feed id (ignored for manual markets)."
            ],
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "initialPrice",
            "docs": [
              "Starting price for manual markets (ignored for Pyth, which reads the oracle)."
            ],
            "type": "u64"
          },
          {
            "name": "maxPriceAgeSecs",
            "type": "u32"
          },
          {
            "name": "maxConfBps",
            "type": "u16"
          },
          {
            "name": "rebalanceFeeBps",
            "type": "u16"
          },
          {
            "name": "takerFeeBps",
            "type": "u16"
          },
          {
            "name": "maxLeverageBps",
            "type": "u32"
          },
          {
            "name": "minLpReserveBps",
            "type": "u16"
          },
          {
            "name": "maxPositionNotional",
            "type": "u64"
          },
          {
            "name": "maxOpenNotional",
            "type": "u64"
          },
          {
            "name": "maxLpCollateral",
            "type": "u64"
          },
          {
            "name": "initialLpUsdc",
            "docs": [
              "Admin's seed LP capital. `DEAD_LP_SHARES` of it is locked forever."
            ],
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "lpDeposited",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "provider",
            "type": "pubkey"
          },
          {
            "name": "amountUsdc",
            "type": "u64"
          },
          {
            "name": "sharesMinted",
            "type": "u64"
          },
          {
            "name": "totalShares",
            "type": "u64"
          },
          {
            "name": "totalLpCollateral",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "lpPosition",
      "docs": [
        "One provider's claim on a market's LP pool, priced at LP value / total shares."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "provider",
            "type": "pubkey"
          },
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "shares",
            "type": "u64"
          },
          {
            "name": "totalDeposited",
            "type": "u64"
          },
          {
            "name": "totalWithdrawn",
            "type": "u64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "lpWithdrawn",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "provider",
            "type": "pubkey"
          },
          {
            "name": "amountUsdc",
            "type": "u64"
          },
          {
            "name": "sharesBurned",
            "type": "u64"
          },
          {
            "name": "totalShares",
            "type": "u64"
          },
          {
            "name": "totalLpCollateral",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "marketUpdated",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "symbol",
            "type": "string"
          },
          {
            "name": "rebalanceFeeBps",
            "type": "u16"
          },
          {
            "name": "takerFeeBps",
            "type": "u16"
          },
          {
            "name": "maxLeverageBps",
            "type": "u32"
          },
          {
            "name": "minLpReserveBps",
            "type": "u16"
          },
          {
            "name": "maxPositionNotional",
            "type": "u64"
          },
          {
            "name": "maxOpenNotional",
            "type": "u64"
          },
          {
            "name": "maxLpCollateral",
            "type": "u64"
          },
          {
            "name": "maxPriceAgeSecs",
            "type": "u32"
          },
          {
            "name": "maxConfBps",
            "type": "u16"
          },
          {
            "name": "paused",
            "type": "bool"
          }
        ]
      }
    },
    {
      "name": "oracleSource",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "manual"
          },
          {
            "name": "pyth"
          }
        ]
      }
    },
    {
      "name": "perpMarket",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "collateralMint",
            "type": "pubkey"
          },
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "symbol",
            "type": "string"
          },
          {
            "name": "oracleSource",
            "type": {
              "defined": {
                "name": "oracleSource"
              }
            }
          },
          {
            "name": "oracle",
            "docs": [
              "Pyth price account (Pubkey::default() for manual markets)."
            ],
            "type": "pubkey"
          },
          {
            "name": "pythFeedId",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "maxPriceAgeSecs",
            "docs": [
              "Trades, rebalances and LP actions need a mark price at most this old (Pyth markets)."
            ],
            "type": "u32"
          },
          {
            "name": "maxConfBps",
            "docs": [
              "Pyth updates whose confidence exceeds this share of the price are ignored."
            ],
            "type": "u16"
          },
          {
            "name": "markPrice",
            "docs": [
              "Mark price in 6-decimal USD (e.g. $200.00 = 200_000_000)."
            ],
            "type": "u64"
          },
          {
            "name": "lastUpdateTs",
            "docs": [
              "Publish time of `mark_price` (Pyth) or when the admin set it (manual)."
            ],
            "type": "i64"
          },
          {
            "name": "rebalanceFeeBps",
            "docs": [
              "Fee in bps on notional traded when the keeper resizes a position along its band."
            ],
            "type": "u16"
          },
          {
            "name": "takerFeeBps",
            "docs": [
              "Fee in bps on notional when opening and closing."
            ],
            "type": "u16"
          },
          {
            "name": "maxLeverageBps",
            "docs": [
              "Max leverage in bps (e.g. 150_000 = 15x)."
            ],
            "type": "u32"
          },
          {
            "name": "minLpReserveBps",
            "docs": [
              "LP capital that must back open interest: realized LP collateral must stay at least this",
              "share of the larger side's full-size notional, for new positions and for withdrawals."
            ],
            "type": "u16"
          },
          {
            "name": "maxPositionNotional",
            "docs": [
              "0 = no limit."
            ],
            "type": "u64"
          },
          {
            "name": "maxOpenNotional",
            "docs": [
              "Cap on the larger side's full-size notional. 0 = no limit."
            ],
            "type": "u64"
          },
          {
            "name": "maxLpCollateral",
            "docs": [
              "Cap on realized LP collateral accepted by deposits. 0 = no limit."
            ],
            "type": "u64"
          },
          {
            "name": "paused",
            "docs": [
              "Blocks new positions and deposits on this market."
            ],
            "type": "bool"
          },
          {
            "name": "totalLpCollateral",
            "docs": [
              "LP cash: seed + deposits + settled trader losses and fees - settled profits - withdrawals."
            ],
            "type": "u64"
          },
          {
            "name": "totalLpShares",
            "type": "u64"
          },
          {
            "name": "totalOpenCollateral",
            "type": "u64"
          },
          {
            "name": "totalOpenEquity",
            "docs": [
              "Sum of open positions' last-settled equity."
            ],
            "type": "u64"
          },
          {
            "name": "totalLongQty",
            "type": "u64"
          },
          {
            "name": "totalShortQty",
            "type": "u64"
          },
          {
            "name": "totalLongMaxQty",
            "docs": [
              "Sum of open positions' full (w = 100%) size; what the book can grow back to."
            ],
            "type": "u64"
          },
          {
            "name": "totalShortMaxQty",
            "type": "u64"
          },
          {
            "name": "longSettledNotional",
            "docs": [
              "Sum of active_qty * last_mark_price per side, so PnL accrued since each position's last",
              "settlement can be valued at the current mark without iterating positions."
            ],
            "type": "u64"
          },
          {
            "name": "shortSettledNotional",
            "type": "u64"
          },
          {
            "name": "totalPositions",
            "type": "u64"
          },
          {
            "name": "rebalanceCount",
            "type": "u64"
          },
          {
            "name": "wickSavesCount",
            "type": "u64"
          },
          {
            "name": "totalFeesCollected",
            "type": "u64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "positionClosed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "position",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "closePrice",
            "type": "u64"
          },
          {
            "name": "finalPayout",
            "type": "u64"
          },
          {
            "name": "feePaid",
            "type": "u64"
          },
          {
            "name": "netPnl",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "positionOpened",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "position",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "isLong",
            "type": "bool"
          },
          {
            "name": "collateralDeposited",
            "type": "u64"
          },
          {
            "name": "maxBaseQty",
            "type": "u64"
          },
          {
            "name": "entryPrice",
            "type": "u64"
          },
          {
            "name": "bandLow",
            "type": "u64"
          },
          {
            "name": "bandHigh",
            "type": "u64"
          },
          {
            "name": "feePaid",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "protocolConfig",
      "docs": [
        "Protocol-wide settings. Created once by the program's upgrade authority."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "admin",
            "docs": [
              "Creates markets, tunes their risk parameters and pauses new risk."
            ],
            "type": "pubkey"
          },
          {
            "name": "collateralMint",
            "docs": [
              "The only token every market may use as collateral (USDC on mainnet)."
            ],
            "type": "pubkey"
          },
          {
            "name": "paused",
            "docs": [
              "Blocks opening positions and LP deposits everywhere. Closing, rebalancing and LP",
              "withdrawals always stay available."
            ],
            "type": "bool"
          },
          {
            "name": "manualOracleEnabled",
            "docs": [
              "True when this binary was built with the `manual-oracle` feature. Never true on mainnet;",
              "kept on-chain so anyone can check which build is deployed."
            ],
            "type": "bool"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "updateMarketParams",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "rebalanceFeeBps",
            "type": {
              "option": "u16"
            }
          },
          {
            "name": "takerFeeBps",
            "type": {
              "option": "u16"
            }
          },
          {
            "name": "maxLeverageBps",
            "type": {
              "option": "u32"
            }
          },
          {
            "name": "minLpReserveBps",
            "type": {
              "option": "u16"
            }
          },
          {
            "name": "maxPositionNotional",
            "type": {
              "option": "u64"
            }
          },
          {
            "name": "maxOpenNotional",
            "type": {
              "option": "u64"
            }
          },
          {
            "name": "maxLpCollateral",
            "type": {
              "option": "u64"
            }
          },
          {
            "name": "maxPriceAgeSecs",
            "type": {
              "option": "u32"
            }
          },
          {
            "name": "maxConfBps",
            "type": {
              "option": "u16"
            }
          },
          {
            "name": "paused",
            "type": {
              "option": "bool"
            }
          }
        ]
      }
    }
  ]
};
