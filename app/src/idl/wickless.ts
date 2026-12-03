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
        "Add LP collateral to back net trader profits and earn band-rebalancing spreads."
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
          "name": "lpPool",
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
                  112,
                  95,
                  112,
                  111,
                  111,
                  108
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
        }
      ]
    },
    {
      "name": "initializeLpPool",
      "docs": [
        "Create the LP share ledger for a market, crediting the authority for the seed collateral."
      ],
      "discriminator": [
        242,
        64,
        1,
        222,
        142,
        46,
        204,
        227
      ],
      "accounts": [
        {
          "name": "authority",
          "writable": true,
          "signer": true
        },
        {
          "name": "market",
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
          "name": "lpPool",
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
                  112,
                  95,
                  112,
                  111,
                  111,
                  108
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
          "name": "authorityLpPosition",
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
                "path": "authority"
              }
            ]
          }
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": []
    },
    {
      "name": "initializeMarket",
      "docs": [
        "Create a soft-liquidation perpetual market and seed initial LP collateral."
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
          "name": "authority",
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
                "kind": "arg",
                "path": "symbol"
              }
            ]
          }
        },
        {
          "name": "collateralMint"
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
          "name": "authorityCollateral",
          "writable": true
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "rent",
          "address": "SysvarRent111111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "symbol",
          "type": "string"
        },
        {
          "name": "initialPrice",
          "type": "u64"
        },
        {
          "name": "rebalanceFeeBps",
          "type": "u16"
        },
        {
          "name": "maxLeverageBps",
          "type": "u32"
        },
        {
          "name": "initialLpUsdc",
          "type": "u64"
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
      "name": "updateOraclePrice",
      "docs": [
        "Update mark/oracle price for the perpetual market."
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
          "name": "authority",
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
        "Burn LP shares for their pro-rata share of LP collateral, subject to the open-interest reserve."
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
          "name": "lpPool",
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
                  112,
                  95,
                  112,
                  111,
                  111,
                  108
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
      "name": "lpPool",
      "discriminator": [
        185,
        127,
        131,
        141,
        197,
        198,
        170,
        147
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
      "msg": "Symbol exceeds maximum length"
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
      "msg": "Insufficient LP vault liquidity for payout"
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
      "msg": "Withdrawal would leave the LP vault below its open-interest reserve"
    },
    {
      "code": 6013,
      "name": "lpPoolInsolvent",
      "msg": "LP pool has outstanding shares but no collateral"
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
              "Live equity while open; the final settled payout once closed."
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
            "name": "rebalanceTicks",
            "type": "u32"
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
      "name": "lpPool",
      "docs": [
        "Share ledger for a market's LP vault. Kept in its own PDA so `PerpMarket`'s layout is unchanged."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "totalShares",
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
      "name": "lpPosition",
      "docs": [
        "One provider's claim on a market's LP vault, priced at `total_lp_collateral / total_shares`."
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
      "name": "perpMarket",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "authority",
            "type": "pubkey"
          },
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
            "name": "markPrice",
            "docs": [
              "Mark price in 6-decimal USD (e.g. $200.00 = 200_000_000)."
            ],
            "type": "u64"
          },
          {
            "name": "lastUpdateTs",
            "type": "i64"
          },
          {
            "name": "totalLpCollateral",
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
            "name": "rebalanceFeeBps",
            "docs": [
              "Rebalance spread fee in bps paid on delta notional during band scaling."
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
          }
        ]
      }
    }
  ]
};
