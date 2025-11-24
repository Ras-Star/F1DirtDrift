using UnityEngine;

public class RacingEffects : MonoBehaviour
{
    public ParticleSystem smokeParticles;
    public float minSpeedForSmoke = 5f;

    private Rigidbody2D rb;
    private CarMovement carMovement;

    void Start()
    {
        rb = GetComponent<Rigidbody2D>();
        carMovement = GetComponent<CarMovement>();
    }

    void Update()
    {
        if (carMovement.isMoving && rb.linearVelocity.magnitude > minSpeedForSmoke)
        {
            smokeParticles.Emit(1);
        }
    }
}
