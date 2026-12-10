---------------------------- MODULE Factory ----------------------------
(* The two rules the factory must never break, whatever order runs interleave in:      *)
(*   NeverOverCap:   what is spent plus what is reserved never passes the site's budget. *)
(*   NoLeakPublished: a drawing that still carries part of an address is never published.*)
(* Each action names the code it stands for. VARIANT picks the code under test:          *)
(*   "current"       the factory as written                                              *)
(*   "spent-only"    the budget check forgets open reservations (a classic race)         *)
(*   "publish-first" a drawing can be published before its final check                  *)
EXTENDS Naturals, FiniteSets

CONSTANTS Runs, Cap, Worst, VARIANT

VARIABLES spent, open, pc, leak
vars == <<spent, open, pc, leak>>

RECURSIVE SumOver(_, _)
SumOver(f, S) == IF S = {} THEN 0 ELSE LET x == CHOOSE x \in S : TRUE IN f[x] + SumOver(f, S \ {x})
Reserved == SumOver(open, Runs)

Init ==
  /\ spent = 0
  /\ open = [r \in Runs |-> 0]
  /\ pc = [r \in Runs |-> "start"]
  /\ leak \in [Runs -> BOOLEAN]         \* any drawing might come out carrying a secret

\* Reserve: ledger.mjs reserve(), called from judgment.mjs call()
Reserve(r) ==
  /\ pc[r] = "start"
  /\ LET room == IF VARIANT = "spent-only" THEN spent + Worst <= Cap
                 ELSE spent + Reserved + Worst <= Cap
     IN IF room
        THEN /\ open' = [open EXCEPT ![r] = Worst]
             /\ pc' = [pc EXCEPT ![r] = "calling"]
        ELSE /\ pc' = [pc EXCEPT ![r] = "drawn"]    \* the step runs without the model
             /\ UNCHANGED open
  /\ UNCHANGED <<spent, leak>>

\* Settle: ledger.mjs settle(); the real cost is at most the reserved worst case
Settle(r) ==
  /\ pc[r] = "calling"
  /\ \E c \in 0..Worst : spent' = spent + c
  /\ open' = [open EXCEPT ![r] = 0]
  /\ pc' = [pc EXCEPT ![r] = "drawn"]
  /\ UNCHANGED leak

\* Release: ledger.mjs release(); the API answered with an error, nothing billed
Release(r) ==
  /\ pc[r] = "calling"
  /\ open' = [open EXCEPT ![r] = 0]
  /\ pc' = [pc EXCEPT ![r] = "drawn"]
  /\ UNCHANGED <<spent, leak>>

\* FinalCheck: pipeline.mjs step 'Final check' (findLeaks)
FinalCheck(r) ==
  /\ pc[r] = "drawn"
  /\ pc' = [pc EXCEPT ![r] = IF leak[r] THEN "withheld" ELSE "checked"]
  /\ UNCHANGED <<spent, open, leak>>

\* Publish: pipeline.mjs step 'Publish' (store.publish)
Publish(r) ==
  /\ \/ pc[r] = "checked"
     \/ VARIANT = "publish-first" /\ pc[r] = "drawn"
  /\ pc' = [pc EXCEPT ![r] = "published"]
  /\ UNCHANGED <<spent, open, leak>>

Done == /\ \A r \in Runs : pc[r] \in {"published", "withheld"}
        /\ UNCHANGED vars

Next == \/ \E r \in Runs : Reserve(r) \/ Settle(r) \/ Release(r) \/ FinalCheck(r) \/ Publish(r)
        \/ Done

Spec == Init /\ [][Next]_vars

NeverOverCap == spent + Reserved <= Cap
NoLeakPublished == \A r \in Runs : pc[r] = "published" => ~leak[r]
=============================================================================
