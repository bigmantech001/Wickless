use anchor_lang::prelude::*;
use anchor_spl::token::Mint;

use crate::constants::{COLLATERAL_DECIMALS, CONFIG_SEED};
use crate::errors::WicklessError;
use crate::program::Wickless;
use crate::state::{ConfigUpdated, ProtocolConfig};

/// Creates the protocol config. Only the program's upgrade authority can call it, so nobody
/// can front-run a fresh deployment and claim the admin role.
#[derive(Accounts)]
pub struct InitializeConfig<'info> {
    #[account(mut)]
    pub upgrade_authority: Signer<'info>,

    #[account(
        init,
        payer = upgrade_authority,
        space = 8 + ProtocolConfig::INIT_SPACE,
        seeds = [CONFIG_SEED],
        bump,
    )]
    pub config: Account<'info, ProtocolConfig>,

    #[account(constraint = collateral_mint.decimals == COLLATERAL_DECIMALS @ WicklessError::InvalidCollateralMint)]
    pub collateral_mint: Account<'info, Mint>,

    #[account(constraint = program.programdata_address()? == Some(program_data.key()) @ WicklessError::Unauthorized)]
    pub program: Program<'info, Wickless>,

    #[account(constraint = program_data.upgrade_authority_address == Some(upgrade_authority.key()) @ WicklessError::Unauthorized)]
    pub program_data: Account<'info, ProgramData>,

    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<InitializeConfig>, admin: Pubkey) -> Result<()> {
    let config = &mut ctx.accounts.config;
    config.admin = admin;
    config.collateral_mint = ctx.accounts.collateral_mint.key();
    config.paused = false;
    config.manual_oracle_enabled = cfg!(feature = "manual-oracle");
    config.bump = ctx.bumps.config;
    emit!(ConfigUpdated { admin, paused: false });
    Ok(())
}
