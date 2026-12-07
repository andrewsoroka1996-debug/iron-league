import "server-only";
import { NextResponse } from "next/server";
import { supabaseAdmin } from "./supabase-admin";
import { calculateAssociationSeries } from "./association-series";
import { getSeasonAssociationSquads } from "./association-squads";

function getBracketSlotFromSeriesId(
  seriesId: string | null
) {
  if (!seriesId) {
    return null;
  }

  const match =
    seriesId.match(
      /-slot-(\d+)-/
    );

  if (!match) {
    return null;
  }

  const slot =
    Number(match[1]);

  if (!Number.isInteger(slot)) {
    return null;
  }

  return slot;
}

export async function readPublicAssociationSeries(
  request: Request
) {
  try {
    const { searchParams } =
      new URL(request.url);

    const season = Number(
      searchParams.get("season")
    );

    const seriesId =
      searchParams.get(
        "series_id"
      );

    /*
      ========================================
      СЕЗОН
      ========================================
    */

    if (
      !Number.isInteger(season) ||
      season < 1 ||
      season > 4
    ) {
      return NextResponse.json(
        {
          error:
            "Невірний сезон",
        },
        {
          status: 400,
        }
      );
    }

    /*
      ========================================
      SERIES ID
      ========================================
    */

    if (!seriesId) {
      return NextResponse.json(
        {
          error:
            "Не вказано ID протистояння",
        },
        {
          status: 400,
        }
      );
    }

    /*
      ========================================
      МАТЧІ СЕРІЇ
      ========================================
    */

    const {
      data,
      error,
    } = await supabaseAdmin
      .from("matches")
      .select(
        `
          id,
          season,
          competition,
          stage,
          round,
          leg,
          participant_type,
          home_id,
          away_id,
          home_goals,
          away_goals,
          status,
          played_at,
          series_id,
          series_home_id,
          series_away_id,
          is_tiebreak
        `
      )
      .eq(
        "season",
        season
      )
      .eq(
        "competition",
        "associations-cup"
      )
      .eq(
        "series_id",
        seriesId
      )
      .order(
        "is_tiebreak",
        {
          ascending: true,
        }
      )
      .order(
        "round",
        {
          ascending: true,
          nullsFirst: false,
        }
      );

    if (error) {
      return NextResponse.json(
        {
          error:
            "Не вдалося завантажити протистояння",
        },
        {
          status: 500,
        }
      );
    }

    const matches =
      data ?? [];

    if (
      matches.length === 0
    ) {
      return NextResponse.json(
        {
          error:
            "Протистояння не знайдено",
        },
        {
          status: 404,
        }
      );
    }

    /*
      ========================================
      АСОЦІАЦІЇ
      ========================================
    */

    const firstMatch =
      matches[0];

    const homeAssociationId =
      firstMatch.series_home_id;

    const awayAssociationId =
      firstMatch.series_away_id;

    if (
      !homeAssociationId ||
      !awayAssociationId
    ) {
      return NextResponse.json(
        {
          error:
            "У протистоянні не вказані асоціації",
        },
        {
          status: 500,
        }
      );
    }

    const associations =
  await getSeasonAssociationSquads(
    season
  );

    const homeAssociation =
      associations.find(
        (association) =>
          association.id ===
          homeAssociationId
      );

    const awayAssociation =
      associations.find(
        (association) =>
          association.id ===
          awayAssociationId
      );

    /*
      ========================================
      РОЗРАХУНОК СЕРІЇ
      ========================================
    */

    const summary =
      calculateAssociationSeries(
        matches.map(
          (match) => ({
            id:
              match.id,

            home_id:
              match.home_id,

            away_id:
              match.away_id,

            home_goals:
              match.home_goals,

            away_goals:
              match.away_goals,

            status:
              match.status,

            is_tiebreak:
              match.is_tiebreak,
          })
        )
      );

    /*
      ========================================
      RESPONSE
      ========================================
    */

    return NextResponse.json({
      success: true,

      series: {
        id:
          seriesId,

        bracket_slot:
          getBracketSlotFromSeriesId(
            seriesId
          ),

        season,

        stage:
          firstMatch.stage,

        home: {
          id:
            homeAssociationId,

          name:
            homeAssociation?.name ??
            homeAssociationId,
        },

        away: {
          id:
            awayAssociationId,

          name:
            awayAssociation?.name ??
            awayAssociationId,
        },
      },

      matches,

      summary,
    });
  } catch (error) {
    console.error(
      "ASSOCIATION SERIES GET ERROR:",
      error
    );

    return NextResponse.json(
      {
        error:
          "Помилка завантаження протистояння",
      },
      {
        status: 500,
      }
    );
  }
}
